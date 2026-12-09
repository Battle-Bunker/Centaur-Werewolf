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
    setShown(false);
    const shownNow = () => { setShown(true); if (!p.me) session.diag.seen(p.id); };
    el.addEventListener("loadeddata", shownNow);
    // How bright our own camera's picture is, for the call's diagnostics and the "black picture" warning. Read
    // straight from the camera's frames (a copy of the track, one frame at a time), never back from an element on
    // screen: reading a playing video back stalls its frames, badly so without a GPU. Each second for the first ten
    // (when a closed shutter or an empty virtual camera shows), then every fifth. Browsers without
    // MediaStreamTrackProcessor (Safari, Firefox) skip it. Others' pictures are not read: each browser reports its own.
    let busy = false, n = 0;
    const sampler = p.me && "MediaStreamTrackProcessor" in window ? setInterval(() => {
      if (track.readyState !== "live" || busy || !(++n <= 10 || n % 5 === 0)) return;
      busy = true;
      void ownBrightness(track).then(l => { if (l !== null) session.diag.frame("me", l); }).finally(() => { busy = false; });
    }, 1000) : undefined;
    const undo = () => { clearInterval(sampler); el.removeEventListener("loadeddata", shownNow); };
    if (p.me || !c) return undo;
    let stopped = false, timer: ReturnType<typeof setInterval> | undefined;
    const copy = () => {
      if (stopped || track.readyState !== "live" || !el.videoWidth) return;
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

/** Average brightness (0 to 255) of the next frame a camera track produces, from its pixels in memory. */
async function ownBrightness(track: MediaStreamTrack): Promise<number | null> {
  const Processor = (window as unknown as { MediaStreamTrackProcessor: new (o: { track: MediaStreamTrack }) => { readable: ReadableStream<VideoFrame> } }).MediaStreamTrackProcessor;
  const copy = track.clone();
  const reader = new Processor({ track: copy }).readable.getReader();
  try {
    const timeout = new Promise<null>(ok => setTimeout(() => ok(null), 1500));
    const got = await Promise.race([reader.read(), timeout]);
    const frame = got && "value" in got ? got.value : undefined;
    if (!frame) return null;
    try {
      const fmt = frame.format ?? "", w = frame.codedWidth, h = frame.codedHeight;
      const buf = new Uint8Array(frame.allocationSize());
      await frame.copyTo(buf);
      let sum = 0, count = 0;
      if (/^(I4|NV12)/.test(fmt)) {
        // The luma plane comes first; video range: 16 is black, 235 white.
        for (let i = 0; i < w * h; i += 97) { sum += buf[i]; count++; }
        return Math.max(0, ((sum / count - 16) * 255) / 219);
      }
      if (/^(RGB|BGR)/.test(fmt)) {
        for (let i = 0; i + 2 < buf.length; i += 4 * 97) { sum += 0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2]; count++; }
        return sum / count;
      }
      return null;
    } finally { frame.close(); }
  } catch { return null; } finally { void reader.cancel().catch(() => {}); copy.stop(); }
}
