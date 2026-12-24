/**
 * Required cards: for each team, an optional set of roles of which at least one must be dealt to a player (the room
 * setting `mustDeal`, set by `setup.setMustDeal`). A team with no set requires nothing: all its cards may lie in the
 * centre. The setting is public, like the deck: it changes what everyone can deduce.
 *
 * A role that is named but not in the deck is ignored, so a set can outlive a change of deck; a set with no role in
 * the deck requires nothing. `requiredCards` gives what is in force.
 */
import { ROLE, ROLES, TEAM_NAME, type RoleId, type Team } from "./roles";

export type MustDeal = Partial<Record<string, RoleId[]>>;
export interface Requirement { team: Team; /** At least one of these, all in the deck, is dealt to a player. */ roles: RoleId[] }

const TEAMS: Team[] = [...new Set(ROLES.map(r => r.team))];

/** The requirements in force for a deck, in the roster's order of teams and roles. */
export function requiredCards(deck: readonly RoleId[], must?: MustDeal | null): Requirement[] {
  return TEAMS.map(team => ({ team, roles: ROLES.filter(r => r.team === team && must?.[team]?.includes(r.id) && deck.includes(r.id)).map(r => r.id) })).filter(r => r.roles.length);
}

/** The setting with one team's set replaced; undefined when nothing is left (the setting is then absent). */
export function withRequired(must: MustDeal | null | undefined, team: string, roles: RoleId[]): Record<string, RoleId[]> | undefined {
  const out: Record<string, RoleId[]> = {};
  for (const [t, set] of Object.entries({ ...must, [team]: [...new Set(roles)] })) if (set?.length) out[t] = set;
  return Object.keys(out).length ? out : undefined;
}

/** Why a team's set is not valid for a deck, or null. */
export function mustDealProblem(deck: readonly RoleId[], team: string, roles: readonly string[]): string | null {
  if (!TEAMS.includes(team as Team)) return `There is no team "${team}": choose one of ${TEAMS.join(", ")}.`;
  for (const id of roles) {
    if (!ROLE[id]) return `There is no role "${id}".`;
    if (ROLE[id].team !== team) return `${ROLE[id].name} is not on this team (${TEAM_NAME[team as Team]}).`;
    if (!deck.includes(id)) return `There is no ${ROLE[id].name} in the deck.`;
  }
  return null;
}

/** Whether the cards dealt to the players meet every requirement. */
export const meetsRequired = (dealt: readonly RoleId[], required: readonly Requirement[]) => required.every(r => r.roles.some(id => dealt.includes(id)));

/** The roles of which one card must lie in the centre when the cards are dealt: a Werewolf for the Sire to give away. */
export const centreNeeds = (deck: readonly RoleId[]): RoleId[] => (deck.includes("sire") ? ["werewolf"] : []);
/** Whether some deal can meet every requirement while the centre keeps the cards it needs. */
export function requirementsFit(deck: readonly RoleId[], required: readonly Requirement[]): boolean {
  const left = [...deck];
  for (const id of centreNeeds(deck)) { const i = left.indexOf(id); if (i < 0) return false; left.splice(i, 1); }
  return required.every(r => r.roles.some(id => left.includes(id)));
}

/** Why the centre cannot hold a card of every team while the players hold their required cards, or null. */
export function mixedCentreProblem(deck: readonly RoleId[], players: number, required: readonly Requirement[]): string | null {
  const teams = [...new Set(deck.map(r => ROLE[r].team))], centre = deck.length - players;
  if (teams.length > centre) return `This deck has ${teams.length} teams, but the centre holds ${centre} cards: turn off "One of each in the centre", or use fewer teams.`;
  // A team with a required card needs a second card for the centre.
  const short = required.find(r => deck.filter(c => ROLE[c].team === r.team).length < 2);
  return short ? `${TEAM_NAME[short.team]} has only one card, which cannot be both required and in the centre.` : null;
}

/** One sentence per requirement in force, for players and models. */
export const describeRequired = (deck: readonly RoleId[], must?: MustDeal | null): string[] => requiredCards(deck, must).map(({ team, roles }) => {
  const names = roles.map(id => ROLE[id].name);
  return `${TEAM_NAME[team]}: ${names.length === 1 ? `at least one ${names[0]} card` : `at least one card among ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`} is always dealt to a player (never all in the centre).`;
});
