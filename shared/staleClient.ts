/**
 * A tab that loaded the app before a deploy keeps running the old bundle against the new backend. The app asks the
 * server for its build id (convex/build.ts) and compares it with its own (shared/buildId.ts); this is the decision,
 * kept pure so it can be tested. src/app/build.tsx acts on it.
 *
 * A reload in the middle of a round is worse than an old bundle that still works (the 9 Dec 2026 play-test: a deploy
 * to develop reloaded every tab mid-game). So while a round is in progress (night, day or vote) the tab never reloads
 * by itself: it offers a quiet, dismissible bar. It reloads by itself only in the lobby, on the result screen, or
 * outside a room, or when the old bundle has actually broken (a crash, or a query or command failing in a way a
 * mismatched backend explains).
 */
import type { Phase } from "./commands";

/** "dev" is a build that was never stamped (local development, the scripted checks): it is never stale. */
export const DEV_BUILD = "dev";
/** No two automatic reloads closer than this. */
export const RELOAD_GAP_MS = 8_000;
/** After this many automatic reloads that did not help, stop and ask the person. */
export const MAX_RELOADS = 3;

/** What the tab remembers across its own reloads (sessionStorage): how many it has made, and when the last was. */
export type ReloadMemory = { count: number; last: number };
export const NO_RELOADS: ReloadMemory = { count: 0, last: 0 };

export type StaleDecision =
  /** Same build, or one side is unstamped, or the server has not answered yet. */
  | { action: "none" }
  /** Stale: reload now. */
  | { action: "reload" }
  /** Stale, but the last reload was a moment ago: look again in `ms`. */
  | { action: "wait"; ms: number }
  /** Stale, and reloading has not helped (or cannot be counted): show the bar and let the person reload. */
  | { action: "ask" }
  /** Stale, but a round is in progress and nothing is broken: offer a dismissible bar, never reload by itself. */
  | { action: "offer" };

/** Where the tab is: the phase of the room in view ("home" outside a room, "unknown" before it is known). */
export type Situation = { phase: Phase | "unknown"; broken: boolean };
/** Outside a room and nothing broken: the default when the caller does not say. */
export const IDLE: Situation = { phase: "home", broken: false };

/** A round is under way: from the deal (the night) to the vote. Unknown counts as under way: never reload blind. */
export const inRound = (phase: Situation["phase"]): boolean => phase === "night" || phase === "day" || phase === "vote" || phase === "unknown";

export const isStale = (client: string, server: string | undefined): boolean =>
  server !== undefined && client !== DEV_BUILD && server !== DEV_BUILD && client !== server;

/**
 * `where`: a round in progress with nothing broken only ever gets an offer; the loop guard below still applies to
 * every automatic reload, a broken bundle's included.
 * `memory` is null when the tab cannot remember its reloads (sessionStorage is unavailable): it then never reloads by
 * itself, because nothing would stop a loop.
 */
export function staleDecision(client: string, server: string | undefined, memory: ReloadMemory | null, now: number, where: Situation = IDLE): StaleDecision {
  if (!isStale(client, server)) return { action: "none" };
  if (inRound(where.phase) && !where.broken) return { action: "offer" };
  if (!memory || memory.count >= MAX_RELOADS) return { action: "ask" };
  const since = now - memory.last;
  if (memory.count > 0 && since >= 0 && since < RELOAD_GAP_MS) return { action: "wait", ms: RELOAD_GAP_MS - since };
  return { action: "reload" };
}
