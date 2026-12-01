/**
 * The deck in play as a roster: every character with how many copies exist, grouped by team. It is public (the deck
 * was built in the open) and reads the deck as a multiset only: the result is the same for any order of the input, so
 * it can never tell where a card was dealt. Order: teams as the roster introduces them (Werewolf, Centaur, Pyre,
 * Loner: the order of the lobby's deck builder), then roster order within a team (the order of ROLES).
 */
import { ROLE, ROLES, type RoleId, type Team } from "./roles";

export interface RosterEntry { role: RoleId; count: number }
export interface RosterTeam { team: Team; /** Cards on this team, copies counted. */ total: number; entries: RosterEntry[] }
export interface Roster { /** Every card: one per player plus the centre. */ total: number; teams: RosterTeam[] }

const TEAM_ORDER: Team[] = [...new Set(ROLES.map(r => r.team))];

export function rosterOf(deck: readonly RoleId[]): Roster {
  const count = new Map<RoleId, number>();
  for (const id of deck) if (ROLE[id]) count.set(id, (count.get(id) ?? 0) + 1);
  const teams = TEAM_ORDER.map(team => {
    const entries = ROLES.filter(r => r.team === team && count.has(r.id)).map(r => ({ role: r.id, count: count.get(r.id)! }));
    return { team, total: entries.reduce((n, e) => n + e.count, 0), entries };
  }).filter(t => t.entries.length);
  return { total: teams.reduce((n, t) => n + t.total, 0), teams };
}
