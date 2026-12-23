/**
 * The table's sounds, made on the spot with Web Audio (no files): a bell at the final minute, a double bell at thirty
 * seconds, a tick for each of the last ten, and a gong with a horn over it when the vote opens. Each is louder than
 * the one before.
 *
 * A browser lets a page make sound only after the person has clicked or typed in it. `armSounds` waits for that; a
 * page nobody has touched stays silent, and what was missed is not played later.
 */
import type { Cue } from "./countdown";

let ctx: AudioContext | null = null;
let out: AudioNode | null = null;
let sink = "";

function wake() {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      // Everything goes through a limiter, so the vote can be loud on small speakers without breaking up.
      const limit = ctx.createDynamicsCompressor();
      limit.threshold.value = -10; limit.ratio.value = 12; limit.attack.value = .002; limit.release.value = .2;
      // The limiter adds gain of its own; this keeps the loudest moment just under clipping.
      const level = ctx.createGain();
      level.gain.value = .72;
      limit.connect(level); level.connect(ctx.destination);
      out = limit;
      if (sink) setSpeaker(sink);
    }
    if (ctx.state !== "running") void ctx.resume().catch(() => {});
  } catch { /* no Web Audio here: the clock is still on screen */ }
}

/** From the first click or key on, sounds can play. Returns the undo. */
export function armSounds(): () => void {
  addEventListener("pointerdown", wake); addEventListener("keydown", wake);
  return () => { removeEventListener("pointerdown", wake); removeEventListener("keydown", wake); };
}

/** Play through the speaker chosen for the call, where the browser can. */
export function setSpeaker(id: string) {
  sink = id;
  const c = ctx as (AudioContext & { setSinkId?(id: string): Promise<void> }) | null;
  void c?.setSinkId?.(id).catch(() => {});
}

function tone(at: number, freq: number, secs: number, gain: number, type: OscillatorType = "sine", o: { to?: number; attack?: number; cut?: number } = {}) {
  const c = ctx!, osc = c.createOscillator(), g = c.createGain(), attack = o.attack ?? .004;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, at + secs);
  g.gain.setValueAtTime(.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + attack);
  g.gain.exponentialRampToValueAtTime(.0001, at + secs);
  let end: AudioNode = g;
  if (o.cut) { const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = o.cut; g.connect(f); end = f; }
  osc.connect(g); end.connect(out!);
  osc.start(at); osc.stop(at + secs + .05);
}
/** A struck bell: its partials are not whole multiples, and the high ones die first. */
const bell = (at: number, f: number, secs: number, gain: number) => [[1, 1], [2.01, .5], [2.76, .35], [5.4, .18]].forEach(([k, a]) => tone(at, f * k, secs / Math.sqrt(k), gain * a));

/** `secs`: the second a tick counts, so the last ones are higher and louder. */
export function play(cue: Cue, secs = 0) {
  // The cues tests and the end-to-end check can see, whether or not this browser may make a sound.
  dispatchEvent(new CustomEvent("cw-cue", { detail: { cue, secs } }));
  if (!ctx || !out) return;
  if (ctx.state !== "running") { void ctx.resume().catch(() => {}); return; }
  const t = ctx.currentTime + .02;
  if (cue === "minute") bell(t, 587, 1.8, .3);
  else if (cue === "half") { bell(t, 659, 1.2, .34); bell(t + .28, 659, 1.5, .34); }
  else if (cue === "tick") {
    const near = (10 - Math.min(10, secs)) / 9;
    tone(t, 700 + 500 * near, .13, .3 + .35 * near, "triangle");
    tone(t, 1400 + 1000 * near, .05, .15 + .15 * near, "square", { cut: 3500 });
  } else {
    // The gong: a deep strike whose pitch sags, under a shimmer.
    tone(t, 110, 3.2, .9, "sine", { to: 98 });
    [[2.3, .4], [3.1, .3], [4.2, .22], [5.9, .12]].forEach(([k, a]) => tone(t, 110 * k, 2.4 / Math.sqrt(k), a));
    // The horn: two short calls and a long one.
    for (const [at, f, s] of [[.12, 294, .24], [.4, 294, .24], [.68, 440, 1.25]]) for (const k of [1, 1.006, 1.5]) tone(t + at, f * k, s, .32, "sawtooth", { attack: .03, cut: 2200 });
  }
}
