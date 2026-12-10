/**
 * What the last seconds of a timed phase say (src/components/TimeWarning.tsx), kept pure so it can be tested.
 * Night planning and the discussion warn in their last 15 s, the (short) vote in its last 10 s.
 */
export const WARN_S = { night: 15, day: 15, vote: 10 } as const;
/** Under this many seconds the bar turns urgent. */
export const URGENT_S = 5;

export interface WarnInput {
  phase: string;
  /** When the phase's timer runs out (server time); null when it has none. */
  ends: number | null;
  /** Server-aligned now. */
  now: number;
  planReady: boolean;
  /** Something of this player's night still takes a rule. */
  nightOpen: boolean;
  voted: boolean;
  dayReady: boolean;
}

export type Warning = { secs: number; urgent: boolean; text: string } | null;

export function timeWarning(i: WarnInput): Warning {
  if (i.phase !== "night" && i.phase !== "day" && i.phase !== "vote") return null;
  if (i.ends === null) return null;
  const left = i.ends - i.now;
  if (left <= 0 || left > WARN_S[i.phase] * 1000) return null;
  const secs = Math.ceil(left / 1000), urgent = secs <= URGENT_S;
  if (i.phase === "night") {
    if (i.planReady) return null;
    return { secs, urgent, text: i.nightOpen ? "left to plan. Any step still without a rule will be decided at random." : "left before the night plays." };
  }
  if (i.phase === "day") return { secs, urgent, text: i.dayReady ? "until the vote opens." : "left to talk. The vote opens when time is up." };
  return { secs, urgent, text: i.voted ? "left to change your vote." : "left to vote. If you do not, the game votes for you at random." };
}
