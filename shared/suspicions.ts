/**
 * Suspicion tokens: a player's own private guesses, placed on players' seats and on the centre cards ("I think Bo is a
 * Werewolf", "I think the Sage is in the centre").
 * They are notes, nothing more: the game never reads them, nobody else ever sees them (not even at the end), and they
 * belong to one game. A token is either a role of the deck ("werewolf") or a team ("team:pyre").
 *
 * Nothing here imports Convex or React.
 */
import { ROLE, TEAM_NAME, roleName, slotKey, type RoleId, type Slot, type Team } from "./roles";

/** At most this many tokens on one seat or centre card: enough for "Werewolf or Spooker, Werewolf team", few enough to read at a glance. */
export const TOKENS_PER_SEAT = 3;
export const TEAM_TOKENS: Team[] = ["werewolf", "centaur", "pyre", "loner"];
const TEAM_PREFIX = "team:";

/** Where tokens lie (`tokenKey`: "2" is seat 2, "c0" the first centre card) → the tokens there, in the order they were placed. */
export type Suspicions = Record<string, string[]>;

export const tokenKey = (at: Slot) => (at.k === "p" ? String(at.i) : slotKey(at));
export const tokenSlot = (key: string): Slot => (key.startsWith("c") ? { k: "c", i: Number(key.slice(1)) } : { k: "p", i: Number(key) });

/** The place a command's arguments name, or why they name none. Exactly one of the two must be given. */
export function tokenPlace(a: { seat?: unknown; center?: unknown }, table: { players: number; center: number }): Slot | string {
  if ((a.seat === undefined) === (a.center === undefined)) return "Name one place: a seat, or a centre card.";
  if (a.seat !== undefined) return Number(a.seat) < table.players ? { k: "p", i: Number(a.seat) } : "There is no such seat.";
  return Number(a.center) < table.center ? { k: "c", i: Number(a.center) } : `There is no such centre card: this table has ${table.center}, counted from 0.`;
}

export const teamToken = (t: Team) => `${TEAM_PREFIX}${t}`;
export const tokenTeam = (token: string): Team | null => (token.startsWith(TEAM_PREFIX) && TEAM_TOKENS.includes(token.slice(TEAM_PREFIX.length) as Team) ? (token.slice(TEAM_PREFIX.length) as Team) : null);
export const tokenRole = (token: string): RoleId | null => (ROLE[token] ? token : null);

/** The tokens a player may place at a table with this deck: each distinct role of the deck, then the teams the deck has. */
export function tokenChoices(deck: readonly RoleId[]): string[] {
  const roles = [...new Set(deck)].filter(r => ROLE[r]);
  const teams = TEAM_TOKENS.filter(t => roles.some(r => ROLE[r].team === t));
  return [...roles, ...teams.map(teamToken)];
}

/** For a person: "Werewolf", "Werewolf team". */
export function tokenName(token: string): string {
  const team = tokenTeam(token);
  return team ? (team === "loner" ? "Loner" : TEAM_NAME[team]) : roleName(token);
}

/** The team a token points at (a role's team, or the team itself), for colouring. */
export function tokenTeamOf(token: string): Team | undefined {
  return tokenTeam(token) ?? ROLE[token]?.team;
}

/** Why a token cannot be placed at this table, or null. */
export function tokenProblem(token: string, deck: readonly RoleId[]): string | null {
  if (tokenChoices(deck).includes(token)) return null;
  if (tokenTeam(token) || tokenRole(token)) return `There is no ${tokenName(token)} in this game's deck.`;
  return `"${token}" is not a token: use a role id from the deck (e.g. "werewolf") or a team ("team:werewolf", "team:centaur", "team:pyre", "team:loner").`;
}

/**
 * Places or removes one token. Placing one already there, or removing one that is not, changes nothing. A place that
 * already holds the most tokens gives up its oldest to make room. Pure: returns a new map.
 */
export function placeToken(s: Suspicions, at: Slot, token: string, on: boolean): Suspicions {
  const key = tokenKey(at), had = s[key] ?? [];
  const next = on ? (had.includes(token) ? had : [...had, token].slice(-TOKENS_PER_SEAT)) : had.filter(t => t !== token);
  const out = { ...s };
  if (next.length) out[key] = next;
  else delete out[key];
  return out;
}

/** Clears one place's tokens, or all of them (no place). */
export function clearTokens(s: Suspicions, at?: Slot): Suspicions {
  if (!at) return {};
  const out = { ...s };
  delete out[tokenKey(at)];
  return out;
}

/** After the game: whether a token was right about the card a seat held at the end (its role, or its team). */
export function tokenRight(token: string, held: RoleId, team: Team): boolean {
  const t = tokenTeam(token);
  return t ? t === team : token === held;
}
