/**
 * What the last seconds of the night's planning say (src/components/TimeWarning.tsx), kept pure so it can be tested.
 * The discussion and the vote have a louder clock of their own (src/app/countdown.ts).
 */
export const WARN_S = 15;
/** Under this many seconds the bar turns urgent. */
export const URGENT_S = 5;

export interface WarnInput {
  phase: string;
  /** When planning runs out (server time); null when it has no timer. */
  ends: number | null;
  /** Server-aligned now. */
  now: number;
  planReady: boolean;
  /** Something of this player's night still takes a rule. */
  nightOpen: boolean;
}

export type Warning = { secs: number; urgent: boolean; text: string } | null;

export function timeWarning(i: WarnInput): Warning {
  if (i.phase !== "night" || i.ends === null || i.planReady) return null;
  const left = i.ends - i.now;
  if (left <= 0 || left > WARN_S * 1000) return null;
  const secs = Math.ceil(left / 1000);
  return { secs, urgent: secs <= URGENT_S, text: i.nightOpen ? "left to plan. Any step still without a rule will be decided at random." : "left before the night plays." };
}
