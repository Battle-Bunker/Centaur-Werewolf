/**
 * What each seat ended as, read from the engine's result and never worked out again here: the team and the win are
 * the engine's (`outcome.teams`, `outcome.winners`), the final character is the card the seat holds at the count as
 * every rule reads it (a copier's card plays as its copy), and the rest says how that differs from the deal.
 */
import { ROLE, TEAM_NAME, roleName, type RoleId, type Team } from "../../shared/roles";
import type { View } from "./store";

type Final = NonNullable<NonNullable<View["game"]>["final"]>;

export interface SeatEnding {
  /** The card dealt to the seat. */
  dealt: RoleId;
  /** The card the seat holds at the end, as printed (a copier's card is still the copier). */
  held: RoleId;
  /** The character the seat ended as: the held card, or what it copied. */
  role: RoleId;
  /** The copier card behind `role`, when the held card is a copy. */
  copier: RoleId | null;
  /** The team the seat ended on (the engine's). */
  team: Team;
  /** The final team is not the one printed on the final character's card (a bite). */
  teamChanged: boolean;
  bitten: boolean;
  /** The held card became a Phoenix at dawn (an Heir). */
  phoenix: boolean;
  won: boolean;
  dead: boolean;
  tally: number;
  vote: number | null;
  randomVote: boolean;
  /** The engine's sentence: why this seat won or lost. */
  why: string;
}

export function seatEnding(final: Final, seat: number): SeatEnding {
  const o = final.outcome;
  const held = final.cards[seat], inst = final.inst[seat];
  const role = (final.adopted[String(inst)] as RoleId | undefined) ?? held;
  const team = o.teams[seat];
  return {
    dealt: final.dealt[seat], held, role, copier: role !== held ? held : null,
    team, teamChanged: ROLE[role]?.team !== team,
    bitten: final.bitten.some(b => b.seat === seat),
    phoenix: final.phoenixInst.includes(inst),
    won: o.winners.includes(seat), dead: o.deaths.includes(seat),
    tally: o.tally[seat] ?? 0, vote: final.votes[seat], randomVote: final.forcedVotes.includes(seat),
    why: o.why[seat] ?? "",
  };
}

/** "Werewolf team", "Centaur team", "The Pyre", "Loner". */
export const teamLabel = (t: Team) => (t === "pyre" ? "The Pyre" : t === "loner" ? "Loner" : TEAM_NAME[t]);
/** The final character in words: "Whisperer", or "Heir, now a Phoenix". */
export const endingRole = (e: SeatEnding) => `${roleName(e.role)}${e.phoenix && !ROLE[e.role]?.tags.includes("phoenix") ? ", now a Phoenix" : ""}`;
/** "Whisperer · Werewolf team". */
export const endingLine = (e: SeatEnding) => `${endingRole(e)} · ${teamLabel(e.team)}`;
/** How the ending differs from the deal, in a few quiet words; null when the seat ended as it was dealt. */
export function endingWas(e: SeatEnding): string | null {
  const parts: string[] = [];
  if (e.dealt !== e.role) parts.push(`dealt ${roleName(e.dealt)}`);
  if (e.copier && e.copier !== e.dealt) parts.push(`holds ${roleName(e.copier)} (a copy)`);
  return parts.length ? parts.join(" · ") : null;
}
/** The whole ending as one sentence, for a tooltip or a screen reader. */
export const endingSentence = (name: string, e: SeatEnding) =>
  `${name} ${e.won ? "won" : "lost"}: ended as ${endingRole(e)} on ${e.team === "loner" ? "no team (a loner)" : e.team === "pyre" ? "the Pyre" : `the ${TEAM_NAME[e.team]}`}${e.dealt !== e.role ? `, dealt ${roleName(e.dealt)}` : ""}${e.copier ? `, holding the ${roleName(e.copier)} that copied it` : ""}${e.bitten ? ", bitten" : ""}${e.dead ? ", eliminated" : ""}.`;
