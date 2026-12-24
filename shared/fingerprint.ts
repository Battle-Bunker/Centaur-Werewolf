/** The canonical fingerprint of a scenario: pure, so the server (convex/game.ts) and the tests compute the same one. */
import { orderOf, type GameState, type LogEntry } from "./engine";
import { defaultOrder, sameOrder } from "./nightOrder";

/** FNV-1a over a string, as 8 hex digits: for seeds derived from labels and for scenario fingerprints. */
export function fnv(text: string, seed = 0x811c9dc5): string {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}

/**
 * A hash of the deal, the night seed, the rules, the night order in force and every night event (who, which step, what
 * happened; `turns` is the length of the timetable, dusk included, so dawn's entries count and the day's do not).
 * What is at its default is left out (no night noise, no mixed centre, the default night order), so a scenario recorded before a
 * setting existed keeps its fingerprint.
 */
export function scenarioFingerprint(s: GameState, log: LogEntry[], turns: number, nightSeed?: number): string {
  const night = log.filter(e => e.turn <= turns).map(e => [e.turn, e.seat, e.role, e.step, e.ev, e.hidden ?? null]);
  const shown = s.shown.map(x => [x.slots, x.role, x.by, x.forged ?? false]);
  const { nightNoise, mixedCentre, ...rest } = s.rules;
  // Rules since removed keep their place in the text, at their defaults, so fingerprints recorded with them still match.
  const known = Object.fromEntries(Object.entries(rest).flatMap(([k, v]) => (k === "eliminationVotes" ? [[k, v], ["mandatorySteps", false]] : k === "bloodPriceCondemned" ? [["openingStatements", false], ["openingSeconds", 60], [k, v]] : [[k, v]])));
  const rules = { ...known, ...(nightNoise ? { nightNoise } : {}), ...(mixedCentre ? { mixedCentre } : {}) };
  const order = orderOf(s);
  const custom = sameOrder(order, defaultOrder([...s.dealt, ...s.dealtCenter])) ? {} : { order };
  const text = JSON.stringify({ dealt: s.dealt, centre: s.dealtCenter, nightSeed: nightSeed ?? null, rules, ...custom, night, shown });
  return `${fnv(text)}${fnv(text, 0x12345678)}`;
}
