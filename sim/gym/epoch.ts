/**
 * What makes two ledger rows comparable (docs/design/gym.md section 1, "Harness epoch").
 *
 * HARNESS_EPOCH changes when a change could shift every game (engine rules, timers, request format, release order).
 * A logic change to ONE role bumps only that role's number in gym/role-versions.json ({"lure": 2}; absent = 1): games
 * of decks that hold it stop counting, every other roster keeps its games. Wording changes bump nothing.
 *
 *   gym-1  9 Dec 2026
 *   gym-2  23 Dec 2026: wolf allies know the Werewolves (PR 58), the Kindler hunt (PR 60), shorter role text (PR 64)
 *   gym-3  24 Dec 2026: the day is one live conversation. Before, every seat wrote at once and a round's messages appeared
 *          together, so two matching messages of one round proved they were independent; and talk was capped
 *   gym-4  30 Dec 2026: a table clock that counts speaking time, questions are usually answered next, seats see who is
 *          silent, turns send only what is new, nights chosen by the players in unskewed draws, players with their own
 *          playbooks and names (docs/gym/PLAYERS.md)
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

export const HARNESS_EPOCH = "gym-4";
export const REPO = resolve(new URL("../..", import.meta.url).pathname);
export const HOME = resolve(process.env.GYM_HOME ?? "/mnt/project-files/gym");

export interface Roster { id: string; name?: string; recommended?: number; deck?: string[]; center?: number; rules?: Record<string, unknown>; /** Per team, roles of which one is dealt to a player (shared/mustDeal.ts). */ mustDeal?: Record<string, string[]>; note?: string; /** Same deck and rules as another roster: its games count for that one. */ sameAs?: string }

/** A definition from git, or (rosters and campaigns added while a run is going) from the shared folder. */
export function definition<T>(kind: "rosters" | "campaigns", id: string): T {
  const git = `${REPO}/gym/${kind}/${id}.json`, live = `${HOME}/${kind}/${id}.json`;
  return JSON.parse(readFileSync(existsSync(git) ? git : live, "utf8")) as T;
}
export const roster = (id: string) => definition<Roster>("rosters", id);

let versions: Record<string, number> | undefined;
/** The version stamp of a deck: "" when every card is at version 1, else e.g. "lure@2,sentry@3". */
export function roleKey(deck: string[]): string {
  versions ??= existsSync(`${REPO}/gym/role-versions.json`) ? JSON.parse(readFileSync(`${REPO}/gym/role-versions.json`, "utf8")) as Record<string, number> : {};
  return [...new Set(deck)].filter(r => (versions![r] ?? 1) > 1).sort().map(r => `${r}@${versions![r]}`).join(",");
}
/**
 * A row as the statistics should read it: a game in which a player left before voting is no fair result, whatever the
 * runner recorded (3% of the games on 24 December, mostly Haiku seats that gave up). Ledger rows are never edited, so this
 * is decided on reading. From gym-3 on: earlier results were written up without it.
 */
export function sound<T extends { epoch: string; valid: boolean; errors?: string[]; why?: string }>(row: T): T {
  const [era, n] = row.epoch.split("-");
  return row.valid && era === "gym" && Number(n) >= 3 && row.errors?.some(e => /^vote@.*no answer/.test(e)) ? { ...row, valid: false, why: "a player left before the vote" } : row;
}
/** Does this row still describe today's game? Same epoch, and the same version of every card in its deck. */
export function isCurrent(row: { epoch: string; roster: string; roleKey?: string; deck?: string[] }): boolean {
  if (row.epoch !== HARNESS_EPOCH) return false;
  let deck = row.deck;
  if (!deck) { try { deck = roster(row.roster).deck; } catch { /* an unknown roster keeps its rows */ } }
  return !deck || (row.roleKey ?? "") === roleKey(deck);
}
