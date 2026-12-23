/**
 * The clock everyone must notice (src/components/VoteClock.tsx), kept pure so it can be tested: how loud the countdown
 * to the vote is at each moment, and which sound is due.
 *
 * The discussion's clock is plain until its final minute, then `heat` climbs from 0 to 1 and the colours, the size and
 * the beat of the digits all follow it. The vote is loud from its first second until you have voted.
 */
export const FINAL_S = 60;
export const HALF_S = 30;
/** The last seconds, counted one by one across the table and out loud. */
export const LAST_S = 10;
/** A player who has not voted is counted down across the table only at the very end: the table is their ballot. */
export const VOTE_LAST_S = 5;

/** The clock's digits: minutes and seconds to the very end, so their width and place never jump. */
export const digits = (secs: number) => `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;

export type Stage = "calm" | "final" | "last" | "vote" | "cast";
export interface Countdown { secs: number; stage: Stage; /** 0 until the final minute, then up to 1 at the end. */ heat: number; /** The second to show across the whole table, if any. */ big: number | null }

export function countdown(i: { phase: "day" | "vote"; ends: number; now: number; voted: boolean }): Countdown {
  const secs = Math.max(0, Math.ceil((i.ends - i.now) / 1000));
  if (i.phase === "vote") return { secs, stage: i.voted ? "cast" : "vote", heat: 1, big: !i.voted && secs > 0 && secs <= VOTE_LAST_S ? secs : null };
  const heat = secs > FINAL_S ? 0 : 1 - secs / FINAL_S;
  return { secs, stage: secs > FINAL_S ? "calm" : secs > LAST_S ? "final" : "last", heat, big: secs > 0 && secs <= LAST_S ? secs : null };
}

export type Cue = "minute" | "half" | "tick" | "vote";

/**
 * The sound due when the clock moves from `was` to `secs`. Only the latest mark counts, and only if the clock just
 * reached it: a page that slept, or was opened late, does not play what it missed.
 */
export function cueAt(i: { phase: "day" | "vote"; was: number | null; secs: number; voted: boolean }): Cue | null {
  if (i.was === null || i.secs >= i.was || i.secs <= 0) return null;
  const reached = (mark: number) => i.was! > mark && i.secs <= mark && i.secs > mark - 3;
  if (i.phase === "vote") return !i.voted && i.secs <= LAST_S ? "tick" : null;
  if (i.secs <= LAST_S) return "tick";
  return reached(FINAL_S) ? "minute" : reached(HALF_S) ? "half" : null;
}
