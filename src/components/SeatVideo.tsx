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
    let stopped = false, timer: ReturnType<typeof setInterval> | undefined, measured = 0;
    const copy = () => {
      if (stopped || track.readyState !== "live" || !el.videoWidth) return;
      setShown(true);
      // About once a second: how bright the picture is, for the call's diagnostics (a black picture is a problem).
      if (performance.now() - measured > 1000) { measured = performance.now(); session.diag.frame(p.me ? "me" : p.id, brightness(el)); }
      if (p.me || !c) return;
      if (c.width !== el.videoWidth || c.height !== el.videoHeight) { c.width = el.videoWidth; c.height = el.videoHeight; }
      c.getContext("2d")?.drawImage(el, 0, 0);
      drawn.current = true;
    };
    if ("requestVideoFrameCallback" in el) { const loop = () => { if (stopped) return; copy(); el.requestVideoFrameCallback(loop); }; el.requestVideoFrameCallback(loop); }
    else timer = setInterval(copy, 100);
    return () => { stopped = true; clearInterval(timer); };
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

/** Average brightness of what a video element shows now, 0 to 255, read from a tiny copy. */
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
