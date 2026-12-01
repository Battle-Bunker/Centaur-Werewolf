/**
 * One person's part in the table's video call (LiveKit), outside React: the connection, their own camera and
 * microphone, and what each other seat's tile should show. `src/app/media.tsx` binds it to the room in view.
 *
 * Rules it keeps (docs/architecture.md, "Presence and the gate"; docs/design/video.md):
 *
 *  - Nothing is captured until the person asks (`join`): that is when the browser's permission prompt appears.
 *  - The server decides who may send and receive (the token's grants, then LiveKit permissions set by the server).
 *    This class only follows: `setPolicy` mutes what the phase closes, and publishes again when it reopens.
 *  - A lost connection and a seat the server has cut off look the same, to the person and to everyone else:
 *      · a remote picture that stops WITHOUT its owner having turned the camera off is never blanked or labelled.
 *        Its tile holds the last frame ("held"), exactly as a stalled stream does, until the seat's presence (the
 *        heartbeat, the same for both causes) says offline, or the picture comes back.
 *      · our own disconnection, whatever its cause, changes nothing we can see except that pictures stop: our own
 *        preview keeps running, the controls stay as they were, and the only message is the app's own "Reconnecting…",
 *        which comes from the heartbeat. Rejoining is silent and automatic, and asks the server for a fresh token
 *        each time, through the dispatcher, so a closed gate refuses it in the words of an unreachable server.
 *      · the LiveKit client's own log is silenced, as the Convex client's is.
 *  - Turning the camera off, or leaving the call, is said out loud (a mute signal first), so others see the avatar at
 *    once; only an unexplained stop is held.
 */
import type { LocalAudioTrack, LocalTrack, LocalVideoTrack, Participant, Room, TrackPublication } from "livekit-client";
import { ConvexError } from "convex/values";
import { MEDIA_CLOSED, type MediaPolicy } from "../../shared/media";

/** What a seat's tile shows: the avatar, a live picture, or the last frame of a picture that stopped unexplained. */
export type Tile = { kind: "off" } | { kind: "live"; track: MediaStreamTrack } | { kind: "held" };
export interface Device { id: string; label: string }
export interface MediaState {
  status: "idle" | "joining" | "joined";
  /** What the person wants; what is actually sent is this AND the phase's policy. */
  mic: boolean;
  cam: boolean;
  /** Their own camera picture, while it is on. */
  preview: MediaStreamTrack | null;
  /** By player id. A seat with no entry shows its avatar. */
  tiles: Record<string, Tile>;
  /** Player ids speaking now. */
  speaking: ReadonlySet<string>;
  mics: Device[];
  cams: Device[];
  micId: string;
  camId: string;
}
export interface Ticket { url: string; token: string }
export interface MediaDeps {
  /**
   * A fresh access token from the server (the `media.join` command). Rejects like any command that is not answered.
   * `background`: nothing on screen waits for it (the silent rejoin), so a refusal need not be held to the deadline
   * that makes it look like silence to the person.
   */
  ticket(background: boolean): Promise<Ticket>;
  /** True for a refusal that means "no answer": the network is down, or the server will not answer this seat. */
  unanswered(e: unknown): boolean;
  toast(text: string, tone?: "error" | "ok"): void;
}

const OFF: Tile = { kind: "off" };
const RETRY_MS = 3000;
/** Longer than the heartbeat's deadline plus its grace (src/app/store.tsx). */
const FRESH_MS = 12_000;
const sleep = (ms: number) => new Promise(ok => setTimeout(ok, ms));
const read = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

export class MediaSession {
  state: MediaState = { status: "idle", mic: true, cam: true, preview: null, tiles: {}, speaking: new Set(), mics: [], cams: [], micId: read("cw.mic"), camId: read("cw.cam") };
  private listeners = new Set<() => void>();
  private lk: typeof import("livekit-client") | null = null;
  private room: Room | null = null;
  private micTrack: LocalAudioTrack | null = null;
  private camTrack: LocalVideoTrack | null = null;
  private policy: MediaPolicy = MEDIA_CLOSED;
  private linkOk = true;
  /** Bumped by every join and leave: an older join, connect or rejoin loop sees it and stops. */
  private gen = 0;
  private queue: Promise<void> = Promise.resolve();
  private rejoining = false;
  private connectedAt = 0;
  /** Remote audio plays through elements kept here, out of sight. */
  private sink: HTMLElement | null = null;

  constructor(private deps: MediaDeps) {}

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  snapshot = () => this.state;
  private set(patch: Partial<MediaState>) { this.state = { ...this.state, ...patch }; for (const fn of this.listeners) fn(); }
  private tile(id: string, t: Tile) { this.set({ tiles: { ...this.state.tiles, [id]: t } }); }
  /** A picture stopped and nobody said why: hold its last frame. A tile that was not live shows the avatar. */
  private lost(id: string) { const t = this.state.tiles[id]; if (t?.kind === "live") this.tile(id, { kind: "held" }); }
  /** A held tile has waited long enough with its seat online: back to the avatar. */
  release(id: string) { if (this.state.tiles[id]?.kind === "held") this.tile(id, OFF); }

  /** The phase's rule changed (from the room view). The server enforces it; this follows it. */
  setPolicy(p: MediaPolicy) {
    const was = this.policy;
    this.policy = p;
    if (was.audio === p.audio && was.video === p.video && was.subscribe === p.subscribe) return;
    // Nothing is received now (night): every tile is an avatar, for everyone at once, and nothing is left "held".
    if (!p.subscribe && Object.keys(this.state.tiles).length) this.set({ tiles: {}, speaking: new Set() });
    void this.apply();
  }

  /**
   * The app's connection to the table (the heartbeat) went or came back. Media follows it: while the table cannot be
   * reached this seat shows as offline to everyone, so it is out of the call too, and it rejoins when the table answers.
   */
  setLink(ok: boolean) {
    this.linkOk = ok;
    const room = this.room;
    if (ok || !room || room.state === "disconnected") return;
    // The heartbeat's verdict is about a heartbeat sent up to ten seconds ago. A call that connected after that, with
    // a token the server has just issued, is newer evidence that the table answers: it is kept.
    if (Date.now() - this.connectedAt < FRESH_MS) return;
    // Pictures are held first, on the frame they show now, and the connection is let go a moment later: tearing it
    // down may flush one last frame, and nothing on screen may move at this point.
    this.holdAll();
    setTimeout(() => { if (room === this.room && !this.linkOk) void room.disconnect(false); }, 200);
  }
  private holdAll() {
    if (!Object.values(this.state.tiles).some(t => t.kind === "live")) return;
    this.set({ tiles: Object.fromEntries(Object.entries(this.state.tiles).map(([id, t]) => [id, t.kind === "live" ? ({ kind: "held" } as Tile) : t])) });
  }

  /** Ask for the camera and microphone (the browser prompts here), then join the call. */
  async join() {
    if (this.state.status !== "idle") return;
    const gen = ++this.gen;
    this.set({ status: "joining" });
    try {
      const lk = (this.lk ??= await import("livekit-client"));
      lk.setLogLevel("silent");
      const got = await this.capture(lk);
      if (gen !== this.gen) return this.stopTracks();
      this.set({ mic: got.mic, cam: got.cam });
      if (!got.mic && !got.cam) this.deps.toast("No camera or microphone could be used. You can still see and hear the table.");
      this.room = this.makeRoom(lk);
      await this.connect(gen);
      if (gen !== this.gen) return;
      this.set({ status: "joined" });
      void this.refreshDevices();
      navigator.mediaDevices?.addEventListener?.("devicechange", this.refreshDevices);
    } catch (e) {
      if (gen !== this.gen) return;
      this.teardown();
      this.deps.toast(this.deps.unanswered(e) ? "Not connected: the video call could not be joined. Try again in a moment." : e instanceof ConvexError ? String(e.data) : "The video call could not be joined. Try again.", "error");
    }
  }

  /** Camera and microphone together; if that is refused or one is missing, whichever of the two can be had. */
  private async capture(lk: typeof import("livekit-client")): Promise<{ mic: boolean; cam: boolean }> {
    const audio = this.state.micId ? { deviceId: this.state.micId } : true;
    const video = { ...(this.state.camId ? { deviceId: this.state.camId } : {}), resolution: lk.VideoPresets43.h360.resolution };
    const take = (tracks: LocalTrack[]) => { for (const t of tracks) { if (t.kind === "audio") this.micTrack = t as LocalAudioTrack; else this.camTrack = t as LocalVideoTrack; } };
    try { take(await lk.createLocalTracks({ audio, video })); } catch {
      try { take(await lk.createLocalTracks({ audio, video: false })); } catch { /* no microphone */ }
      try { take(await lk.createLocalTracks({ audio: false, video })); } catch { /* no camera */ }
    }
    return { mic: !!this.micTrack, cam: !!this.camTrack };
  }

  private makeRoom(lk: typeof import("livekit-client")): Room {
    const E = lk.RoomEvent, Camera = lk.Track.Source.Camera;
    // Local tracks belong to this class, not to the connection: they outlive a disconnection of any kind.
    const room = new lk.Room({ adaptiveStream: false, dynacast: true, stopLocalTrackOnUnpublish: false, publishDefaults: { simulcast: true } });
    const remote = (p: Participant | undefined): p is Participant => !!p && p !== room.localParticipant;
    room
      .on(E.TrackSubscribed, (track, pub, p) => {
        if (room !== this.room) return;
        if (track.kind === "video") { if (pub.source === Camera) this.tile(p.identity, pub.isMuted ? OFF : { kind: "live", track: track.mediaStreamTrack }); }
        else { const el = track.attach(); el.dataset.player = p.identity; this.audioSink().appendChild(el); }
      })
      .on(E.TrackUnsubscribed, (track, pub, p) => {
        if (track.kind === "video") { if (room === this.room && pub.source === Camera) this.lost(p.identity); }
        else for (const el of track.detach()) el.remove();
      })
      // Said out loud by its owner: camera off. The avatar, at once.
      .on(E.TrackMuted, (pub: TrackPublication, p: Participant) => { if (room === this.room && remote(p) && pub.source === Camera) this.tile(p.identity, OFF); })
      .on(E.TrackUnmuted, (pub: TrackPublication, p: Participant) => { if (room === this.room && remote(p) && pub.source === Camera && pub.track) this.tile(p.identity, { kind: "live", track: pub.track.mediaStreamTrack }); })
      .on(E.ParticipantDisconnected, p => { if (room === this.room) this.lost(p.identity); })
      .on(E.ActiveSpeakersChanged, speakers => { if (room === this.room) this.set({ speaking: new Set(speakers.map(s => s.identity)) }); })
      .on(E.ParticipantPermissionsChanged, (_prev, p) => { if (room === this.room && p === room.localParticipant) void this.apply(); })
      .on(E.Disconnected, () => this.dropped(room));
    return room;
  }

  private audioSink() {
    if (!this.sink) { this.sink = document.createElement("div"); this.sink.hidden = true; this.sink.dataset.media = "audio"; document.body.appendChild(this.sink); }
    return this.sink;
  }

  /** A fresh token from the server, then the room. Throws when either does not answer. */
  private async connect(gen: number, background = false) {
    const t = await this.deps.ticket(background);
    const room = this.room;
    if (gen !== this.gen || !room) return;
    await room.connect(t.url, t.token, { autoSubscribe: true });
    if (gen !== this.gen) { void room.disconnect(false); return; }
    this.connectedAt = Date.now();
    this.set({ speaking: new Set() });
    void room.startAudio().catch(() => {});
    await this.apply();
  }

  /**
   * The connection ended and the person did not ask for it: a lost network, or the server put this seat out. Either
   * way: pictures hold their last frame, nothing else on screen changes, and a quiet loop asks to come back in.
   */
  private dropped(room: Room) {
    if (room !== this.room || this.state.status !== "joined") return;
    this.holdAll();
    this.sink?.replaceChildren();
    void this.rejoin(this.gen);
  }

  private async rejoin(gen: number) {
    if (this.rejoining) return;
    this.rejoining = true;
    try {
      while (gen === this.gen && this.state.status === "joined") {
        // Not while the table itself cannot be reached: the heartbeat decides when this seat is back.
        if (!this.linkOk) { await sleep(200); continue; }
        try {
          await this.connect(gen, true);
          if (this.room?.state === "connected") return;
        } catch (e) {
          // A real answer that is a refusal (no longer in the room, video switched off on the server): stop for good.
          if (e instanceof ConvexError && !this.deps.unanswered(e)) { if (gen === this.gen) void this.leave(); return; }
        }
        // Again in a few seconds, or the moment the table answers again after not answering: so the return follows
        // the heartbeat closely, whatever kept this seat out.
        const wasOk = this.linkOk, until = Date.now() + RETRY_MS;
        while (gen === this.gen && Date.now() < until && !(this.linkOk && !wasOk)) await sleep(200);
      }
    } finally { this.rejoining = false; }
  }

  /** Make what is sent match what the person wants and the phase allows. One at a time. */
  private apply() { return (this.queue = this.queue.then(() => this.applyNow()).catch(() => {})); }
  private async applyNow() {
    const lk = this.lk;
    if (!lk || this.state.status === "idle") return;
    const lp = this.room?.state === "connected" ? this.room.localParticipant : null;
    for (const kind of ["video", "audio"] as const) {
      const want = (kind === "video" ? this.state.cam : this.state.mic) && this.policy[kind];
      let track: LocalAudioTrack | LocalVideoTrack | null = kind === "video" ? this.camTrack : this.micTrack;
      try {
        if (want && !track) {
          if (kind === "video") track = this.camTrack = await lk.createLocalVideoTrack({ ...(this.state.camId ? { deviceId: this.state.camId } : {}), resolution: lk.VideoPresets43.h360.resolution });
          else track = this.micTrack = await lk.createLocalAudioTrack(this.state.micId ? { deviceId: this.state.micId } : {});
        }
        if (!track) continue;
        if (want && track.isMuted) await track.unmute();
        if (!want && !track.isMuted) await track.mute();
      } catch {
        // The device is gone or was refused: it is off, and says so.
        this.set(kind === "video" ? { cam: false } : { mic: false });
        this.deps.toast(kind === "video" ? "Your camera could not be turned on." : "Your microphone could not be turned on.", "error");
        continue;
      }
      // Published muted when off, so others are told "off" instead of seeing an unexplained stop. If the server has
      // not opened this source yet, the publish is refused; the permission change that follows runs this again.
      if (lp && lp.permissions?.canPublish && this.policy[kind] && !lp.getTrackPublications().some(p => p.track === track)) {
        try { await lp.publishTrack(track, { source: kind === "video" ? lk.Track.Source.Camera : lk.Track.Source.Microphone }); } catch { /* retried on the next change */ }
      }
    }
    const preview = this.camTrack && !this.camTrack.isMuted ? this.camTrack.mediaStreamTrack : null;
    if (preview !== this.state.preview) this.set({ preview });
  }

  toggleMic() { if (this.needsJoin()) return; this.set({ mic: !this.state.mic }); void this.apply(); }
  toggleCam() { if (this.needsJoin()) return; this.set({ cam: !this.state.cam }); void this.apply(); }
  private needsJoin() { if (this.state.status === "joined") return false; this.deps.toast("Join the video call first."); return true; }

  refreshDevices = async () => {
    const lk = this.lk;
    if (!lk) return;
    const list = async (kind: MediaDeviceKind) => (await lk.Room.getLocalDevices(kind, false).catch(() => [])).filter(d => d.deviceId).map((d, i) => ({ id: d.deviceId, label: d.label || `${kind === "audioinput" ? "Microphone" : "Camera"} ${i + 1}` }));
    const [mics, cams] = await Promise.all([list("audioinput"), list("videoinput")]);
    this.set({ mics, cams });
  };

  /** Use another microphone or camera, now and next time. */
  async setDevice(kind: "mic" | "cam", id: string) {
    write(kind === "mic" ? "cw.mic" : "cw.cam", id);
    this.set(kind === "mic" ? { micId: id } : { camId: id });
    const track = kind === "mic" ? this.micTrack : this.camTrack;
    try { await track?.setDeviceId(id); } catch { this.deps.toast("That device could not be used.", "error"); }
    await this.apply();
  }

  /** Leave the call: say "camera off, microphone off" first, so every tile shows the avatar at once; then go. */
  async leave() {
    if (this.state.status === "idle") return;
    this.gen++;
    const room = this.room;
    this.room = null;
    this.set({ status: "idle", preview: null, tiles: {}, speaking: new Set() });
    navigator.mediaDevices?.removeEventListener?.("devicechange", this.refreshDevices);
    try {
      if (room?.state === "connected") { await Promise.all([this.camTrack?.mute(), this.micTrack?.mute()]); await sleep(150); }
      await room?.disconnect(true);
    } catch { /* already gone */ }
    this.stopTracks();
    this.sink?.replaceChildren();
  }

  private stopTracks() { this.camTrack?.stop(); this.micTrack?.stop(); this.camTrack = this.micTrack = null; }
  private teardown() {
    const room = this.room;
    this.room = null;
    void room?.disconnect(true).catch(() => {});
    this.stopTracks();
    this.sink?.replaceChildren();
    this.set({ status: "idle", preview: null, tiles: {}, speaking: new Set() });
  }
}

/** The session of the room in view, for the command runner (`ui.toggleMic` and friends are registry commands). */
export const mediaBus: { current: MediaSession | null } = { current: null };
