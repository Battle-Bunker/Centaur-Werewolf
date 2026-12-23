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
import { cameraProblem, cameraProblemText, MEDIA_CLOSED, type CameraProblem, type MediaPolicy } from "../../shared/media";
import { MediaDiag, OWN_BLACK, SLOW_JOIN, type MediaReport } from "./mediaDiag";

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
  /** Player ids in the call whose microphone is published and muted by its owner (the muted-mic badge). */
  micMuted: ReadonlySet<string>;
  mics: Device[];
  cams: Device[];
  /** Speakers and headphones; empty where the browser cannot choose where sound plays (Safari, iOS). */
  outs: Device[];
  micId: string;
  camId: string;
  /**
   * Why our camera is not on although the person did not turn it off (held by another app or tab, missing, refused,
   * stopped): shown beside the controls with "Try camera again" (`retryCamera`) until it works or they turn it off.
   */
  camProblem: CameraProblem | null;
  /** Where the table's sound plays; "" is the system's default. */
  outId: string;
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
  /** Sends what the call looked like from here to the server (`media.report`), for the people fixing it. Never shown. */
  report?(r: MediaReport, cam?: unknown): Promise<unknown>;
  /** This table's code: a page reloaded while in its call (a deploy reloads every tab) comes back into it. */
  room?: string;
}

const OFF: Tile = { kind: "off" };
/** sessionStorage: the call this tab was in. A reload does not leave the call (no `leave` runs); anything else does. */
const REJOIN = "cw.mediaJoined";
/** A remembered call older than this is not rejoined by itself. */
const REJOIN_MS = 3 * 3600_000;
const store = (k: string, v: string | null) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* private mode */ } };
const RETRY_MS = 3000;
/** Longer than the heartbeat's deadline plus its grace (src/app/store.tsx). */
const FRESH_MS = 12_000;
const sleep = (ms: number) => new Promise(ok => setTimeout(ok, ms));
const read = (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

export class MediaSession {
  state: MediaState = { status: "idle", mic: true, cam: true, preview: null, tiles: {}, speaking: new Set(), micMuted: new Set(), mics: [], cams: [], outs: [], micId: read("cw.mic"), camId: read("cw.cam"), outId: read("cw.out"), camProblem: null };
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
  /** What happened, for the people fixing the call: events, connection, per-tile frames (src/app/mediaDiag.ts). */
  readonly diag: MediaDiag;

  constructor(private deps: MediaDeps) {
    this.diag = new MediaDiag(() => this.room, () => this.state, r => this.deps.report?.(r, this.camState()), problem => {
      if (problem === SLOW_JOIN) this.deps.toast("The video call is taking a long time to connect. The network here may be blocking video calls (some venue and office Wi-Fi does): a phone's hotspot usually works.", "error");
      if (problem === OWN_BLACK && this.state.cam) this.deps.toast("Your camera is sending a black picture. If it has a cover or a privacy switch, open it; or pick another camera with the settings button (the sliders).", "error");
    });
  }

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
    // Nothing is received now (night, the vote): every tile is an avatar, for everyone at once, and nothing is left "held".
    if (!p.subscribe && (Object.keys(this.state.tiles).length || this.state.micMuted.size)) this.set({ tiles: {}, speaking: new Set(), micMuted: new Set() });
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

  /**
   * After a reload (a deploy reloads every open tab), back into the call this tab was in, without a click: only when
   * the browser already allows the camera or microphone here, so no prompt can appear that nobody asked for.
   */
  async resume() {
    if (this.state.status !== "idle" || !this.deps.room) return;
    let was: { room?: string; at?: number } = {};
    try { was = JSON.parse(sessionStorage.getItem(REJOIN) ?? "{}"); } catch { /* none */ }
    if (was.room !== this.deps.room || !was.at || Date.now() - was.at > REJOIN_MS) return;
    const granted = async (name: string) => { try { return (await navigator.permissions.query({ name } as unknown as PermissionDescriptor)).state === "granted"; } catch { return false; } };
    if (!(await granted("camera")) && !(await granted("microphone"))) return;
    await this.join();
  }

  /** Ask for the camera and microphone (the browser prompts here), then join the call. */
  async join() {
    if (this.state.status !== "idle") return;
    const gen = ++this.gen;
    this.set({ status: "joining" });
    this.diag.start();
    // For the end-to-end harness and for anyone debugging in the console: the session that joined last.
    (window as unknown as { __cwMedia?: MediaSession }).__cwMedia = this;
    try {
      const lk = (this.lk ??= await import("livekit-client"));
      lk.setLogLevel("silent");
      const got = await this.capture(lk);
      if (gen !== this.gen) return this.stopTracks();
      this.set({ mic: got.mic, cam: got.cam, camProblem: got.camProblem ?? null });
      this.checkNext = true;
      // The person sees themselves the moment the camera is theirs, not once the call has connected: a slow or
      // failing connection must not look like a broken camera.
      this.syncPreview();
      if (got.refused) this.deps.toast("The browser was not allowed to use your camera and microphone. You can still see and hear the table. To join with them, allow them for this site (the icon at the left of the address bar) and join again.");
      else if (got.camProblem) this.deps.toast(cameraProblemText(got.camProblem, got.mic).long, "error");
      else if (!got.mic && !got.cam) this.deps.toast("No camera or microphone could be used. You can still see and hear the table.");
      this.room = this.makeRoom(lk);
      await this.connect(gen);
      if (gen !== this.gen) return;
      this.set({ status: "joined" });
      this.diag.event("joined");
      if (this.deps.room) store(REJOIN, JSON.stringify({ room: this.deps.room, at: Date.now() }));
      void this.refreshDevices();
      navigator.mediaDevices?.addEventListener?.("devicechange", this.refreshDevices);
    } catch (e) {
      if (gen !== this.gen) return;
      this.diag.event("join-failed", errText(e));
      this.diag.flush();
      this.teardown();
      this.deps.toast(this.deps.unanswered(e) ? "Not connected: the video call could not be joined. Try again in a moment." : e instanceof ConvexError ? String(e.data) : "The video call could not be joined. Try again.", "error");
    }
  }

  /** Camera and microphone together; if that is refused or one is missing, whichever of the two can be had. */
  private async capture(lk: typeof import("livekit-client")): Promise<{ mic: boolean; cam: boolean; refused?: boolean; camProblem?: CameraProblem }> {
    const audio = this.state.micId ? { deviceId: this.state.micId } : true;
    const video = { ...(this.state.camId ? { deviceId: this.state.camId } : {}), resolution: lk.VideoPresets43.h360.resolution };
    const take = (tracks: LocalTrack[]) => { for (const t of tracks) { if (t.kind === "audio") this.micTrack = t as LocalAudioTrack; else this.adoptCam(t as LocalVideoTrack); } };
    const t0 = Date.now();
    let camProblem: CameraProblem | undefined;
    try { take(await lk.createLocalTracks({ audio, video })); } catch (e) {
      this.diag.event("capture-both-failed", errText(e));
      // Refused or dismissed: the person said no (or the browser did for them). Asking again, once per device, would
      // put up two more prompts in a row; they can join again when they choose.
      if (e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError")) return { mic: false, cam: false, refused: true };
      try { take(await lk.createLocalTracks({ audio, video: false })); } catch (e2) { this.diag.event("capture-mic-failed", errText(e2)); }
      try { take(await lk.createLocalTracks({ audio: false, video })); } catch (e3) {
        this.diag.event("capture-cam-failed", errText(e3));
        // The camera alone failed (most often: held by a Meet, Zoom or Teams call, or another tab). The person joins
        // with the microphone and is told why, with a way to try the camera again without rejoining.
        camProblem = cameraProblem(errName(e3));
        this.diag.event("cam-problem", camProblem);
      }
    }
    this.diag.event("captured", `mic=${!!this.micTrack} cam=${!!this.camTrack} ${this.camTrack?.mediaStreamTrack.label ?? ""} after ${Date.now() - t0}ms`);
    return { mic: !!this.micTrack, cam: !!this.camTrack, ...(camProblem && !this.camTrack ? { camProblem } : {}) };
  }

  /**
   * Our camera track. LiveKit may swap the browser track inside it at any time (unmuting after the night restarts the
   * camera; a device change, the system's default camera changing, or a phone coming back from the background
   * re-acquires it), and stops the old one. Whatever shows our own picture must follow, or it shows a stopped track:
   * a black or frozen tile while everyone else sees us fine.
   */
  private adoptCam(t: LocalVideoTrack | null) {
    if (this.camTrack === t) return;
    this.camTrack?.off("restarted", this.onCamRestarted).off("ended", this.onCamEnded);
    this.camTrack = t;
    t?.on("restarted", this.onCamRestarted).on("ended", this.onCamEnded);
    this.watchSource();
  }
  /** The browser track's own signals (no frames coming from the camera, and back), for the diagnostics. */
  private watched: MediaStreamTrack | null = null;
  private watchSource() {
    const m = this.camTrack?.mediaStreamTrack ?? null;
    if (m === this.watched) return;
    this.watched?.removeEventListener("mute", this.onSourceMute);
    this.watched?.removeEventListener("unmute", this.onSourceUnmute);
    this.watched = m;
    m?.addEventListener("mute", this.onSourceMute);
    m?.addEventListener("unmute", this.onSourceUnmute);
  }
  private onSourceMute = () => this.diag.event("cam-no-frames", this.watched?.label);
  private onSourceUnmute = () => this.diag.event("cam-frames-again", this.watched?.label);
  /** What our camera track is doing now, for the diagnostics. */
  camState() {
    const t = this.camTrack, m = t?.mediaStreamTrack, st = m?.getSettings?.();
    return t ? { lkMuted: t.isMuted, state: m?.readyState, sourceMuted: m?.muted, enabled: m?.enabled, label: m?.label, size: st ? `${st.width}x${st.height}@${st.frameRate}` : undefined, published: !!this.room?.localParticipant.getTrackPublications().some(p => p.track === t) } : null;
  }
  private onCamRestarted = () => { this.diag.event("cam-restarted", this.camTrack?.mediaStreamTrack.label); this.watchSource(); this.syncPreview(); };
  /** The camera stopped by itself (unplugged, taken by another app, the system revoked it). */
  private onCamEnded = () => {
    this.diag.event("cam-ended", this.camTrack?.mediaStreamTrack.label);
    this.syncPreview();
    // In the background (a phone switching apps) LiveKit takes it back by itself on return; otherwise it is gone.
    if (document.visibilityState === "hidden" || this.state.status === "idle") return;
    // Off, said out loud (a mute), so others see the avatar; turning it on again unmutes, which opens the camera anew.
    this.set({ cam: false, camProblem: "stopped" });
    void this.apply();
    this.deps.toast(cameraProblemText("stopped", this.state.mic).long, "error");
  };
  /** Camera tracks whose picture is to be checked for black: the one taken at joining, and one the person chose. */
  private toCheck = new WeakSet<MediaStreamTrack>();
  private checkNext = false;
  checkPicture(t: MediaStreamTrack) { if (this.checkNext) { this.checkNext = false; this.toCheck.add(t); } return this.toCheck.has(t); }

  /** Our own picture is whatever the camera track holds now, while it is on and live. */
  private syncPreview() {
    const t = this.camTrack?.mediaStreamTrack;
    const preview = this.camTrack && !this.camTrack.isMuted && t?.readyState === "live" ? t : null;
    if (preview === this.state.preview) return;
    if (!preview && this.camTrack) this.diag.event("preview-off", `lkMuted=${this.camTrack.isMuted} state=${t?.readyState}`);
    this.set({ preview });
  }

  private makeRoom(lk: typeof import("livekit-client")): Room {
    const E = lk.RoomEvent, Camera = lk.Track.Source.Camera;
    // Local tracks belong to this class, not to the connection: they outlive a disconnection of any kind.
    const room = new lk.Room({ adaptiveStream: false, dynacast: true, stopLocalTrackOnUnpublish: false, publishDefaults: { simulcast: true } });
    const remote = (p: Participant | undefined): p is Participant => !!p && p !== room.localParticipant;
    room
      .on(E.TrackSubscribed, (track, pub, p) => {
        if (room !== this.room) return;
        this.diag.event("subscribed", `${p.identity} ${track.kind}${pub.isMuted ? " muted" : ""}`);
        if (track.kind === "video") { if (pub.source === Camera) this.tile(p.identity, pub.isMuted ? OFF : { kind: "live", track: track.mediaStreamTrack }); }
        else { const el = track.attach(); el.dataset.player = p.identity; this.audioSink().appendChild(el); void this.route(el); }
        this.syncMicMuted(room);
      })
      .on(E.TrackUnsubscribed, (track, pub, p) => {
        if (track.kind === "video") { if (room === this.room && pub.source === Camera) this.lost(p.identity); }
        else for (const el of track.detach()) el.remove();
        if (room === this.room) this.syncMicMuted(room);
      })
      // Said out loud by its owner: camera off. The avatar, at once.
      .on(E.TrackMuted, (pub: TrackPublication, p: Participant) => { if (room === this.room && remote(p)) { if (pub.source === Camera) this.tile(p.identity, OFF); else this.syncMicMuted(room); } })
      .on(E.TrackUnmuted, (pub: TrackPublication, p: Participant) => { if (room === this.room && remote(p)) { if (pub.source === Camera) { if (pub.track) this.tile(p.identity, { kind: "live", track: pub.track.mediaStreamTrack }); } else this.syncMicMuted(room); } })
      .on(E.TrackPublished, () => { if (room === this.room) this.syncMicMuted(room); })
      .on(E.TrackUnpublished, () => { if (room === this.room) this.syncMicMuted(room); })
      .on(E.ParticipantConnected, () => { if (room === this.room) this.syncMicMuted(room); })
      .on(E.ParticipantDisconnected, p => { if (room === this.room) { this.lost(p.identity); this.syncMicMuted(room); } })
      .on(E.ActiveSpeakersChanged, speakers => { if (room === this.room) this.set({ speaking: new Set(speakers.map(s => s.identity)) }); })
      .on(E.ParticipantPermissionsChanged, (_prev, p) => { if (room === this.room && p === room.localParticipant) void this.apply(); })
      .on(E.Disconnected, reason => { this.diag.event("disconnected", String(reason ?? "")); this.dropped(room); })
      .on(E.ConnectionStateChanged, s => { if (room === this.room) this.diag.event("state", s); })
      .on(E.Reconnecting, () => this.diag.event("reconnecting"))
      .on(E.Reconnected, () => this.diag.event("reconnected"))
      .on(E.MediaDevicesError, e => this.diag.event("devices-error", errText(e)))
      .on(E.ActiveDeviceChanged, (kind, id) => { this.diag.event("active-device", `${kind} ${id.slice(0, 8)}`); if (kind === "videoinput") this.syncPreview(); })
      .on(E.TrackSubscriptionFailed, (sid, p) => this.diag.event("subscribe-failed", `${p?.identity ?? "?"} ${sid}`))
      .on(E.LocalTrackPublished, pub => this.diag.event("published", pub.source));
    return room;
  }

  /**
   * Who has muted their own microphone: a remote microphone that is published and muted. Muting is said out loud
   * (LiveKit's mute signal), as turning the camera off is. A seat whose microphone is merely unpublished (the phase
   * closed it, the server cut it off, or it has none) gets no badge: that is not something its owner did.
   */
  private syncMicMuted(room: Room) {
    const Mic = this.lk?.Track.Source.Microphone;
    if (!Mic) return;
    const ids = new Set<string>();
    for (const p of room.remoteParticipants.values()) if (p.getTrackPublication(Mic)?.isMuted) ids.add(p.identity);
    const was = this.state.micMuted;
    if (ids.size === was.size && [...ids].every(id => was.has(id))) return;
    this.set({ micMuted: ids });
  }

  /** Send one remote voice to the chosen speaker. Where the browser cannot choose, or the device is gone, the default plays. */
  private async route(el: HTMLMediaElement) {
    const id = this.state.outId;
    if (!canChooseOutput() || !id) return;
    try { await (el as HTMLMediaElement & { setSinkId(id: string): Promise<void> }).setSinkId(id); } catch (e) { this.diag.event("set-output-failed", errText(e)); }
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
    const t0 = Date.now();
    this.diag.event("connecting", background ? "rejoin" : "join");
    await room.connect(t.url, t.token, { autoSubscribe: true });
    if (gen !== this.gen) { void room.disconnect(false); return; }
    this.diag.event("connected", `${Date.now() - t0}ms`);
    this.connectedAt = Date.now();
    this.set({ speaking: new Set() });
    this.syncMicMuted(room);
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
          if (kind === "video") { track = await lk.createLocalVideoTrack({ ...(this.state.camId ? { deviceId: this.state.camId } : {}), resolution: lk.VideoPresets43.h360.resolution }); this.adoptCam(track as LocalVideoTrack); }
          else track = this.micTrack = await lk.createLocalAudioTrack(this.state.micId ? { deviceId: this.state.micId } : {});
        }
        if (!track) continue;
        if (want && track.isMuted) await track.unmute();
        // A camera that ended while on (taken, or lost in the background): open it anew in the same track, so it stays
        // published and nobody has to rejoin.
        else if (want && kind === "video" && track.mediaStreamTrack.readyState === "ended") await (track as LocalVideoTrack).restartTrack();
        if (!want && !track.isMuted) await track.mute();
      } catch (e) {
        this.diag.event(`${kind}-on-failed`, errText(e));
        // The device is gone, held by another app, or was refused: it is off, and says why.
        if (kind === "video") {
          const problem = cameraProblem(errName(e));
          this.diag.event("cam-problem", problem);
          this.set({ cam: false, camProblem: problem });
          this.deps.toast(cameraProblemText(problem, this.state.mic && this.policy.audio).long, "error");
        } else {
          this.set({ mic: false });
          this.deps.toast("Your microphone could not be turned on.", "error");
        }
        continue;
      }
      // Published muted when off, so others are told "off" instead of seeing an unexplained stop. If the server has
      // not opened this source yet, the publish is refused; the permission change that follows runs this again.
      if (lp && lp.permissions?.canPublish && this.policy[kind] && !lp.getTrackPublications().some(p => p.track === track)) {
        try { await lp.publishTrack(track, { source: kind === "video" ? lk.Track.Source.Camera : lk.Track.Source.Microphone }); } catch (e) { this.diag.event("publish-failed", `${kind} ${errText(e)}`); /* retried on the next change */ }
      }
    }
    this.syncPreview();
  }

  toggleMic() { if (this.needsJoin()) return; this.set({ mic: !this.state.mic }); void this.apply(); }
  toggleCam() { if (this.needsJoin()) return; this.set({ cam: !this.state.cam, camProblem: null }); void this.apply(); }
  /**
   * "Try camera again": open the camera anew while staying in the call (no rejoin, no new token, the microphone
   * untouched). A camera track kept from before is restarted in place; otherwise a new one is made and published.
   * If it still fails, the problem is set again with its reason.
   */
  async retryCamera() {
    if (this.needsJoin()) return;
    this.diag.event("cam-retry", this.state.camProblem ?? "");
    this.set({ cam: true, camProblem: null });
    await this.apply();
    if (this.state.cam) this.diag.event("cam-retry-ok", this.camTrack?.mediaStreamTrack.label);
  }
  private needsJoin() { if (this.state.status === "joined") return false; this.deps.toast("Join the video call first."); return true; }

  refreshDevices = async () => {
    const lk = this.lk;
    if (!lk) return;
    const name = { audioinput: "Microphone", videoinput: "Camera", audiooutput: "Speaker" } as const;
    // "default" and "communications" are the system's own choice, shown once as the default entry instead.
    const list = async (kind: MediaDeviceKind) => (await lk.Room.getLocalDevices(kind, false).catch(() => [])).filter(d => d.deviceId && (kind !== "audiooutput" || (d.deviceId !== "default" && d.deviceId !== "communications"))).map((d, i) => ({ id: d.deviceId, label: d.label || `${name[kind]} ${i + 1}` }));
    const [mics, cams, outs] = await Promise.all([list("audioinput"), list("videoinput"), canChooseOutput() ? list("audiooutput") : []]);
    this.set({ mics, cams, outs });
  };

  /** Play the table's sound through another speaker (or headphones), now and next time. "" is the system's default. */
  async setOutput(id: string) {
    write("cw.out", id);
    this.set({ outId: id });
    if (!canChooseOutput()) return;
    const els = [...(this.sink?.querySelectorAll("audio") ?? [])] as (HTMLMediaElement & { setSinkId(id: string): Promise<void> })[];
    try { await Promise.all(els.map(el => el.setSinkId(id))); } catch (e) { this.diag.event("set-output-failed", errText(e)); this.deps.toast("That speaker could not be used.", "error"); }
  }

  /** Use another microphone or camera, now and next time. */
  async setDevice(kind: "mic" | "cam", id: string) {
    write(kind === "mic" ? "cw.mic" : "cw.cam", id);
    this.set(kind === "mic" ? { micId: id } : { camId: id });
    const track = kind === "mic" ? this.micTrack : this.camTrack;
    if (kind === "cam") this.checkNext = true;
    try { await track?.setDeviceId(id); } catch (e) { this.diag.event("set-device-failed", `${kind} ${errText(e)}`); this.deps.toast("That device could not be used.", "error"); }
    this.syncPreview();
    await this.apply();
  }

  /** Leave the call: say "camera off, microphone off" first, so every tile shows the avatar at once; then go. */
  async leave() {
    if (this.state.status === "idle") return;
    this.gen++;
    const room = this.room;
    this.room = null;
    this.set({ status: "idle", preview: null, tiles: {}, speaking: new Set(), micMuted: new Set(), camProblem: null });
    store(REJOIN, null);
    this.diag.event("left");
    this.diag.flush();
    this.diag.stop();
    navigator.mediaDevices?.removeEventListener?.("devicechange", this.refreshDevices);
    try {
      if (room?.state === "connected") { await Promise.all([this.camTrack?.mute(), this.micTrack?.mute()]); await sleep(150); }
      await room?.disconnect(true);
    } catch { /* already gone */ }
    this.stopTracks();
    this.sink?.replaceChildren();
  }

  private stopTracks() { this.camTrack?.stop(); this.micTrack?.stop(); this.adoptCam(null); this.micTrack = null; }
  private teardown() {
    const room = this.room;
    this.room = null;
    void room?.disconnect(true).catch(() => {});
    this.stopTracks();
    this.sink?.replaceChildren();
    this.set({ status: "idle", preview: null, tiles: {}, speaking: new Set(), micMuted: new Set(), camProblem: null });
    this.diag.stop();
  }
}

const errName = (e: unknown) => (e instanceof Error || e instanceof DOMException ? e.name : undefined);
/** Whether this browser can choose where sound plays (not Safari or iOS, as of 2026). */
export const canChooseOutput = () => typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
const errText = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e)).slice(0, 160);

/** The session of the room in view, for the command runner (`ui.toggleMic` and friends are registry commands). */
export const mediaBus: { current: MediaSession | null } = { current: null };
