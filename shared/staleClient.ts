/**
 * A tab that loaded the app before a deploy keeps running the old bundle against the new backend. The app asks the
 * server for its build id (convex/build.ts) and compares it with its own (shared/buildId.ts); this is the decision,
 * kept pure so it can be tested. src/app/build.tsx acts on it.
 */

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
  | { action: "ask" };

export const isStale = (client: string, server: string | undefined): boolean =>
  server !== undefined && client !== DEV_BUILD && server !== DEV_BUILD && client !== server;

/**
 * `memory` is null when the tab cannot remember its reloads (sessionStorage is unavailable): it then never reloads by
 * itself, because nothing would stop a loop.
 */
export function staleDecision(client: string, server: string | undefined, memory: ReloadMemory | null, now: number): StaleDecision {
  if (!isStale(client, server)) return { action: "none" };
  if (!memory || memory.count >= MAX_RELOADS) return { action: "ask" };
  const since = now - memory.last;
  if (memory.count > 0 && since >= 0 && since < RELOAD_GAP_MS) return { action: "wait", ms: RELOAD_GAP_MS - since };
  return { action: "reload" };
}
