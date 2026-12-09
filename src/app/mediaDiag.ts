/**
 * What the video call looked like from this browser, kept for the people fixing it (never shown at the table):
 * a short log of what happened (permission, capture, connect, devices, subscriptions, drops), the network path the
 * call took (direct, or relayed through TURN, over UDP or TCP or TLS), what each connection carried, and for each
 * tile whether pictures arrived; and whether our own camera sends a black picture (each browser reports its own).
 *
 * It reaches the server through `media.report` (convex/media.ts `saveReport`, table `mediaReports`): at join, every
 * REPORT_MS while in the call, when something goes wrong, and on leaving. After a play-test, `npx convex data
 * mediaReports` shows what every seat saw. In the page it is `window.__cwMedia.diag.snapshot()`, which the end-to-end
 * harness (e2e/) reads.
 */
import type { Room } from "livekit-client";
import type { MediaState } from "./mediaSession";

export interface MediaEvent { t: number; k: string; d?: string }
export interface PathInfo { local?: string; remote?: string; rttMs?: number; state?: string }
export interface InboundVideo { frames: number; fps?: number; w?: number; h?: number; kbps?: number; freezes?: number }
export interface TileDiag { kind: string; firstFrameMs?: number; lastFrameMs?: number; lum?: number; blackSinceMs?: number }
export interface MediaReport {
  session: string;
  startedAt: number;
  at: number;
  ua: string;
  status: string;
  connection?: string;
  publisher?: PathInfo;
  subscriber?: PathInfo;
  outbound?: { frames: number; fps?: number; w?: number; h?: number; kbps?: number; limited?: string };
  inbound: Record<string, InboundVideo>;
  tiles: Record<string, TileDiag>;
  events: MediaEvent[];
  problems: string[];
}

const MAX_EVENTS = 80;
const SAMPLE_MS = 5_000;
const REPORT_MS = 30_000;
/** Average brightness (0 to 255) under which a picture counts as black. A dark room is 20 or more; a covered lens or a virtual camera with nothing behind it is under 6. */
export const BLACK_LUM = 8;
export const OWN_BLACK = "own camera sends a black picture";
export const SLOW_JOIN = "still joining after 20 s";
/** A tile whose picture has been black, or has shown no frame at all, for this long is a problem worth reporting. */
const PROBLEM_MS = 6_000;

export class MediaDiag {
  private t0 = 0;
  private session = "";
  private events: MediaEvent[] = [];
  private tiles: Record<string, TileDiag> = {};
  private stats: Pick<MediaReport, "connection" | "publisher" | "subscriber" | "outbound" | "inbound"> = { inbound: {} };
  private prevBytes = new Map<string, { bytes: number; at: number }>();
  private timer: ReturnType<typeof setInterval> | undefined;
  private lastReport = 0;
  private reported = new Set<string>();

  /** `warn`: a problem the person can fix themselves was seen (once per join). */
  constructor(private room: () => Room | null, private state: () => MediaState, private send: (r: MediaReport) => unknown, private warn: (problem: string) => void = () => {}) {}

  start() {
    this.stop();
    this.t0 = Date.now();
    this.session = Math.random().toString(36).slice(2, 10);
    this.events = []; this.tiles = {}; this.stats = { inbound: {} }; this.prevBytes.clear(); this.reported.clear();
    this.lastReport = 0;
    this.event("join", typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 120) : "");
    this.timer = setInterval(() => void this.tick(), SAMPLE_MS);
  }
  stop() { clearInterval(this.timer); this.timer = undefined; }

  event(k: string, d?: string) {
    if (!this.t0) return;
    this.events.push({ t: Date.now() - this.t0, k, ...(d ? { d } : {}) });
    if (this.events.length > MAX_EVENTS) this.events.splice(1, this.events.length - MAX_EVENTS);
  }

  /** Our own camera's picture was measured (src/components/SeatVideo.tsx): its average brightness. `id` is "me". */
  frame(id: string, lum: number) {
    if (!this.t0) return;
    const now = Date.now() - this.t0, t = (this.tiles[id] ??= { kind: "live" });
    if (t.firstFrameMs === undefined) { t.firstFrameMs = now; this.event("first-frame", `${id} lum=${lum.toFixed(0)}`); }
    t.lastFrameMs = now;
    t.lum = Math.round(lum);
    if (lum < BLACK_LUM) t.blackSinceMs ??= now; else t.blackSinceMs = undefined;
  }
  /** Another seat's picture showed its first frame on screen. */
  seen(id: string) {
    if (!this.t0) return;
    const t = (this.tiles[id] ??= { kind: "live" });
    if (t.firstFrameMs === undefined) { t.firstFrameMs = Date.now() - this.t0; this.event("first-frame", id); }
  }
  /** How long our own camera has been sending black, in ms (0: not black). */
  ownBlackFor() { const t = this.tiles.me; return t?.blackSinceMs !== undefined ? Date.now() - this.t0 - t.blackSinceMs : 0; }

  /** Problems seen now, in words, for the report. */
  problems(): string[] {
    const out: string[] = [], now = Date.now() - this.t0, st = this.state();
    if (st.status === "joining" && now > 20_000) out.push(SLOW_JOIN);
    if (this.ownBlackFor() > PROBLEM_MS) out.push(OWN_BLACK);
    if (st.cam && st.status === "joined" && !st.preview) out.push("camera on but no preview track");
    for (const [id, tile] of Object.entries(st.tiles)) {
      const d = this.tiles[id];
      if (tile.kind !== "live") continue;
      if (d?.firstFrameMs === undefined && (this.stats.inbound[id]?.frames ?? 0) === 0 && now > PROBLEM_MS) out.push(`${id}: subscribed, no frame decoded`);
    }
    return out;
  }

  snapshot(): MediaReport {
    const st = this.state();
    const tiles: Record<string, TileDiag> = {};
    for (const [id, t] of Object.entries(st.tiles)) tiles[id] = { ...this.tiles[id], kind: t.kind };
    if (this.tiles.me) tiles.me = { ...this.tiles.me, kind: st.preview ? "live" : "off" };
    return { session: this.session, startedAt: this.t0, at: Date.now(), ua: navigator.userAgent.slice(0, 200), status: st.status, ...this.stats, tiles, events: this.events.slice(), problems: this.problems() };
  }

  /** Send now (a failed join, leaving). */
  flush() { if (this.t0) { this.lastReport = Date.now(); void Promise.resolve(this.send(this.snapshot())).catch(() => {}); } }

  private async tick() {
    try { await this.sample(); } catch { /* stats are best effort */ }
    const problems = this.problems(), fresh = problems.filter(p => !this.reported.has(p));
    for (const p of fresh) { this.reported.add(p); this.event("problem", p); this.warn(p); }
    if (fresh.length || Date.now() - this.lastReport >= REPORT_MS) this.flush();
  }

  /** The connections' own statistics: which network path each took, and what video went out and came in. */
  private async sample() {
    const room = this.room();
    if (!room) return;
    this.stats.connection = room.state;
    // `engine.pcManager` is LiveKit's own (not a documented API): read defensively.
    const pcm = (room as unknown as { engine?: { pcManager?: { publisher?: { getStats(): Promise<RTCStatsReport> }; subscriber?: { getStats(): Promise<RTCStatsReport> } } } }).engine?.pcManager;
    const [pub, sub] = await Promise.all([pcm?.publisher?.getStats().catch(() => null), pcm?.subscriber?.getStats().catch(() => null)]);
    if (pub) this.stats.publisher = pathOf(pub);
    if (sub) this.stats.subscriber = pathOf(sub);
    // One connection for both directions (LiveKit's single peer connection mode): it is the subscriber path too.
    else if (pub) this.stats.subscriber = this.stats.publisher;
    const recv = sub ?? pub;
    const now = Date.now();
    const kbps = (key: string, bytes: number) => {
      const prev = this.prevBytes.get(key); this.prevBytes.set(key, { bytes, at: now });
      return prev && now > prev.at ? Math.round(((bytes - prev.bytes) * 8) / (now - prev.at)) : undefined;
    };
    if (pub) {
      let best: MediaReport["outbound"];
      pub.forEach(r => {
        if (r.type !== "outbound-rtp" || r.kind !== "video") return;
        const o = { frames: r.framesSent ?? 0, fps: r.framesPerSecond, w: r.frameWidth, h: r.frameHeight, kbps: kbps(`out:${r.id}`, r.bytesSent ?? 0), limited: r.qualityLimitationReason !== "none" ? r.qualityLimitationReason : undefined };
        if (!best || (o.w ?? 0) > (best.w ?? 0)) best = o;
      });
      this.stats.outbound = best;
    }
    if (recv) {
      // Which participant a received track belongs to: by the browser track's id.
      const owner = new Map<string, string>();
      for (const p of room.remoteParticipants.values()) for (const pubn of p.trackPublications.values()) if (pubn.track) owner.set(pubn.track.mediaStreamTrack.id, p.identity);
      const inbound: Record<string, InboundVideo> = {};
      recv.forEach(r => {
        if (r.type !== "inbound-rtp" || r.kind !== "video") return;
        const id = owner.get(r.trackIdentifier) ?? r.trackIdentifier;
        inbound[id] = { frames: r.framesDecoded ?? 0, fps: r.framesPerSecond, w: r.frameWidth, h: r.frameHeight, kbps: kbps(`in:${r.id}`, r.bytesReceived ?? 0), freezes: r.freezeCount };
      });
      this.stats.inbound = inbound;
    }
  }
}

/** The candidate pair a connection is using: e.g. "relay/udp→host/udp" (relayed through TURN over UDP). */
function pathOf(stats: RTCStatsReport): PathInfo {
  let pair: RTCIceCandidatePairStats | undefined;
  stats.forEach(r => { if (r.type === "transport" && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId); });
  if (!pair) stats.forEach(r => { if (r.type === "candidate-pair" && (r.nominated || r.selected) && r.state === "succeeded") pair = r; });
  if (!pair) {
    let state: string | undefined;
    stats.forEach(r => { if (r.type === "candidate-pair") state = state === "succeeded" ? state : r.state; });
    return { state: state ?? "no candidates" };
  }
  const cand = (id: string) => { const c = stats.get(id); return c ? `${c.candidateType}/${c.relayProtocol ?? c.protocol}` : "?"; };
  return { local: cand(pair.localCandidateId), remote: cand(pair.remoteCandidateId), rttMs: pair.currentRoundTripTime !== undefined ? Math.round(pair.currentRoundTripTime * 1000) : undefined, state: pair.state };
}
