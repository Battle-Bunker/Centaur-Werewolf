/**
 * A seat's picture: the player's live camera inside the 4:3 tile, over the avatar. Three states (src/app/mediaSession.ts):
 * off (nothing here: the avatar shows), live (the stream), held (the last frame of a stream that stopped without its
 * owner turning the camera off). Held is deliberately silent: it looks like a stalled stream because, as far as anyone
 * at the table can tell, it is one. Whether that seat has gone is said by presence alone, the same for every cause.
 */
import { useEffect, useRef, useState } from "react";
import { useMedia } from "../app/media";
import { useApp, type View } from "../app/store";
import { usePresence } from "./Setup";

/** A held picture goes back to the avatar once its seat has been online this long without the picture returning (longer than the presence timeout, so a seat on its way to "offline" never gets here). */
const HELD_ONLINE_MS = 20_000;

/**
 * Whether a seat shows the muted-microphone badge: its owner, in the call, has muted their own microphone while
 * microphones are open. Not at night (every microphone is closed by the phase, so a badge would say nothing), not on
 * an offline seat (its state is unknown), and not for a seat that is simply not in the call.
 */
export function useMicMuted(p: View["players"][number], offline: boolean): boolean {
  const { state } = useMedia();
  const { view } = useApp();
  const policy = view?.media.policy;
  if (!policy?.audio || !policy.subscribe || offline || state.status !== "joined") return false;
  return p.me ? !state.mic : state.micMuted.has(p.id);
}

export function SeatVideo({ p }: { p: View["players"][number] }) {
  const { session, state } = useMedia();
  const { view, link } = useApp();
  const presence = usePresence(p);
  const receiving = !!view?.media.policy.subscribe;
  const tile = p.me ? (state.preview ? { kind: "live" as const, track: state.preview } : { kind: "off" as const })
    : receiving ? (state.tiles[p.id] ?? { kind: "off" as const }) : { kind: "off" as const };
  const video = useRef<HTMLVideoElement>(null), still = useRef<HTMLCanvasElement>(null);
  const track = tile.kind === "live" ? tile.track : null;

  /** Whether the still holds a picture. */
  const drawn = useRef(false);
  /**
   * Whether the live stream has shown a frame yet. Until it has, the tile stays clear and the avatar shows through:
   * a subscription arrives before its media does, and when the media never comes (a network that carries the call's
   * signalling but not its pictures) a dark box would read as a broken camera.
   */
  const [shown, setShown] = useState(false);

  // Live: play the stream, and copy every frame it presents onto the still underneath. The copy is made WHILE the
  // stream is healthy, because once a stream is taken away (the server removing its sender, say) the browser may
  // blank the element before this component hears of it, and a lost network never does that: the held picture must
  // not depend on which of the two happened.
  useEffect(() => {
    const el = video.current, c = still.current;
    if (!el || !track) return;
    el.srcObject = new MediaStream([track]);
    void el.play().catch(() => {});
    // Our own camera is never waited for: it is here, not on the network. Another seat's picture is shown once the
    // element has a frame, whichever of these says so first (one event alone proved not enough: on 9 Dec a Windows
    // Chrome left a live picture hidden behind the avatar).
    setShown(!!p.me);
    let done = !!p.me;
    const shownNow = () => { if (done || !el.videoWidth) return; done = true; setShown(true); session.diag.seen(p.id); };
    const EVENTS = ["loadeddata", "playing", "resize", "timeupdate"] as const;
    for (const e of EVENTS) el.addEventListener(e, shownNow);
    const poll = setInterval(() => { shownNow(); if (done) clearInterval(poll); }, 250);
    // How bright our own camera's picture is, for the call's diagnostics and the "black picture" warning: read a few
    // times in the first ten seconds after joining or choosing a camera (when a closed shutter or an empty virtual
    // camera shows), then never again: reading a playing element back stalls its frames for a moment where there is
    // no GPU, so not while the call is under way. Read back from the element, on a tiny canvas. Not from the camera's own frames
    // (MediaStreamTrackProcessor): holding camera frames starved Windows cameras of buffers, so nothing was sent
    // and the person's own tile fell back to the avatar (9 Dec 2026). Others' pictures are not read: each browser
    // reports its own camera.
    const born = trackBorn(track);
    const timers = p.me && session.checkPicture(track) ? OWN_SAMPLES_MS.map(at => setTimeout(() => {
      if (track.readyState === "live" && el.videoWidth && !el.paused) session.diag.frame("me", brightness(el));
      session.diag.event("own-tile", ownTileState(el));
    }, Math.max(0, born + at - performance.now()))) : [];
    const undo = () => { timers.forEach(clearTimeout); clearInterval(poll); for (const e of EVENTS) el.removeEventListener(e, shownNow); };
    if (p.me || !c) return undo;
    let stopped = false, timer: ReturnType<typeof setInterval> | undefined;
    const copy = () => {
      if (stopped || track.readyState !== "live" || !el.videoWidth) return;
      shownNow();
      if (c.width !== el.videoWidth || c.height !== el.videoHeight) { c.width = el.videoWidth; c.height = el.videoHeight; }
      c.getContext("2d")?.drawImage(el, 0, 0);
      drawn.current = true;
    };
    if ("requestVideoFrameCallback" in el) { const loop = () => { if (stopped) return; copy(); el.requestVideoFrameCallback(loop); }; el.requestVideoFrameCallback(loop); }
    else timer = setInterval(copy, 100);
    return () => { stopped = true; clearInterval(timer); undo(); };
  }, [track, p.me, p.id, session]);

  // Held: the still is shown and the element stops. With no picture ever shown there is nothing to hold, and the tile
  // is the avatar it already looked like.
  useEffect(() => {
    if (tile.kind !== "held") return;
    video.current?.pause();
    if (!drawn.current) session.release(p.id);
  }, [tile.kind, session, p.id]);

  // Not while this page itself is reconnecting: then nothing on it changes.
  useEffect(() => {
    if (tile.kind !== "held" || presence !== "online" || link !== "ok") return;
    const t = setTimeout(() => session.release(p.id), HELD_ONLINE_MS);
    return () => clearTimeout(t);
  }, [tile.kind, presence, link, session, p.id]);

  if (tile.kind === "off") return null;
  return (
    <span className={`seat-video${p.me ? " is-mirror" : ""}${tile.kind === "live" && !shown ? " is-waiting" : ""}`} data-video={tile.kind} data-shown={tile.kind === "live" ? String(shown) : undefined}>
      <video ref={video} autoPlay playsInline muted />
      <canvas ref={still} hidden={tile.kind !== "held"} />
    </span>
  );
}

/** When our own camera is read, in ms after its track first showed (`trackBorn`). */
const OWN_SAMPLES_MS = [2000, 8000];
const born = new WeakMap<MediaStreamTrack, number>();
/** When a track first showed here: a tile mounted again (a resize, a layout change) does not start its readings over. */
function trackBorn(t: MediaStreamTrack) { let b = born.get(t); if (b === undefined) { b = performance.now(); born.set(t, b); } return b; }

/** Average brightness (0 to 255) of what a video element shows now, from a tiny copy. */
let probe: CanvasRenderingContext2D | null = null;
function brightness(el: HTMLVideoElement): number {
  probe ??= Object.assign(document.createElement("canvas"), { width: 16, height: 12 }).getContext("2d", { willReadFrequently: true });
  if (!probe) return 255;
  probe.drawImage(el, 0, 0, 16, 12);
  const d = probe.getImageData(0, 0, 16, 12).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
  return sum / (d.length / 4);
}

/** What the person's own tile looks like on screen, for the diagnostics: is the picture actually visible? */
function ownTileState(el: HTMLVideoElement): string {
  const box = el.closest(".seat-video") as HTMLElement | null, r = el.getBoundingClientRect(), cs = getComputedStyle(el), bs = box ? getComputedStyle(box) : null;
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return `${el.videoWidth}x${el.videoHeight} rs=${el.readyState} paused=${el.paused} box=${Math.round(r.width)}x${Math.round(r.height)} opacity=${cs.opacity} vis=${cs.visibility} disp=${cs.display} cls=${box?.className ?? "none"} boxOpacity=${bs?.opacity} top=${top === el ? "video" : (top as HTMLElement | null)?.className || top?.tagName || "none"}`.slice(0, 300);
}
