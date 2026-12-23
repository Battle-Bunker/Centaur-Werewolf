/**
 * What each seat ended as, read from the engine's result and never worked out again here: the team and the win are
 * the engine's (`outcome.teams`, `outcome.winners`), the final character is the card the seat holds at the count as
 * every rule reads it (a copier's card plays as its copy), and the rest says how that differs from the deal.
 *
 * A seat's EFFECTIVE team is the side whose result decided its own. For nearly everyone that is the engine's team. A
 * loner whose card wins WITH another seat (the Oxpecker: `win: "markWins"` in shared/roles.ts) takes the effective
 * team of the seat its card is bonded to, read from the result's `marks` (keyed by the held card, as the engine reads
 * them). A loner with a condition of its own (the Cuckoo: `win: "markEliminated"`) stays a loner, and the condition and
 * its target are named. Whether anyone won is never decided here.
 */
import { aRole, ROLE, TEAM_NAME, roleName, type RoleId, type Team } from "../../shared/roles";
import type { Counted } from "../../shared/engine";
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
  /** The card behind `role` when the held card turned at dawn (a Whelp's, now a Werewolf) or at the vote (a Moonstruck). */
  turned: RoleId | null;
  /** The team the seat ended on by the engine's count (a bonded Oxpecker is still a loner here). */
  ownTeam: Team;
  /** The effective team: the side whose result decided this seat's (the bonded seat's, for an Oxpecker). */
  team: Team;
  /** The effective team is not the one printed on the final character's card (a bite, a bond). */
  teamChanged: boolean;
  /** A loner's mark: the seat its card wins with ("with") or needs eliminated ("fall"); `seat` null when it marked nobody (or itself). */
  mark: { kind: "with" | "fall"; seat: number | null } | null;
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
  /** How this seat's elimination counted (the engine's `outcome.counted`); null when not eliminated or not known. */
  counted: Counted | null;
}

/** The character a seat's held card plays as (a copier's card plays as its copy). */
const playsAs = (final: Final, seat: number): RoleId => (final.outcome.moonstruck?.includes(seat) ? "werewolf" : undefined) ?? ((final.turned?.[String(final.inst[seat])] ?? final.adopted[String(final.inst[seat])]) as RoleId | undefined) ?? final.cards[seat];
/** A loner's mark, as the engine reads it: by the card the seat holds, and only while the seat counts as a loner. */
function markOf(final: Final, seat: number): SeatEnding["mark"] {
  const win = ROLE[playsAs(final, seat)]?.win;
  if (final.outcome.teams[seat] !== "loner" || (win !== "markWins" && win !== "markEliminated")) return null;
  const at = (final.marks ?? {})[String(final.inst[seat])];
  return { kind: win === "markWins" ? "with" : "fall", seat: at === undefined || at === seat ? null : at };
}
/** The side whose result decided this seat's: its own team, or, bonded, that of the seat it wins with. */
function effectiveTeam(final: Final, seat: number, seen: number[] = []): Team {
  const m = markOf(final, seat);
  if (m?.kind !== "with" || m.seat === null || seen.includes(m.seat)) return final.outcome.teams[seat];
  return effectiveTeam(final, m.seat, [...seen, seat]);
}

export function seatEnding(final: Final, seat: number): SeatEnding {
  const o = final.outcome;
  const held = final.cards[seat], inst = final.inst[seat];
  const role = playsAs(final, seat), turned = !!final.turned?.[String(inst)] || !!o.moonstruck?.includes(seat);
  const team = effectiveTeam(final, seat);
  return {
    dealt: final.dealt[seat], held, role, copier: role !== held && !turned ? held : null, turned: turned ? held : null,
    ownTeam: o.teams[seat], team, teamChanged: ROLE[role]?.team !== team, mark: markOf(final, seat),
    bitten: final.bitten.some(b => b.seat === seat),
    phoenix: final.phoenixInst.includes(inst),
    won: o.winners.includes(seat), dead: o.deaths.includes(seat),
    tally: o.tally[seat] ?? 0, vote: final.votes[seat], randomVote: final.forcedVotes.includes(seat),
    why: o.why[seat] ?? "",
    counted: o.counted?.[seat] ?? null,
  };
}

/** "Werewolf team", "Centaur team", "The Pyre", "Loner". */
export const teamLabel = (t: Team) => (t === "pyre" ? "The Pyre" : t === "loner" ? "Loner" : TEAM_NAME[t]);
/** The final character in words: "Whisperer", or "Heir, now a Phoenix". */
export const endingRole = (e: SeatEnding) => (e.turned ? `${roleName(e.turned)}, now ${aRole(e.role)}` : `${roleName(e.role)}${e.phoenix && !ROLE[e.role]?.tags.includes("phoenix") ? ", now a Phoenix" : ""}`);
/**
 * Why the seat's side is what it is, when the card alone does not say: "bonded to Pejman", "bitten",
 * "egged Di: wins if Di is eliminated". `name` gives a seat's player name.
 */
export function endingReason(e: SeatEnding, name: (seat: number) => string): string | null {
  if (e.mark?.kind === "with") return e.mark.seat === null ? "bonded to nobody" : `bonded to ${name(e.mark.seat)}`;
  if (e.mark?.kind === "fall") return e.mark.seat === null ? "laid no egg" : `egged ${name(e.mark.seat)}: wins if ${name(e.mark.seat)} is eliminated`;
  return e.bitten ? "bitten" : null;
}
/** "Whisperer · Werewolf team"; "Oxpecker · with the Werewolf team (bonded to Pejman)"; "Sage · Werewolf team (bitten)". */
export function endingLine(e: SeatEnding, name?: (seat: number) => string): string {
  const reason = name ? endingReason(e, name) : null;
  const side = e.team !== e.ownTeam ? `with ${e.team === "loner" ? "a loner" : e.team === "pyre" ? "the Pyre" : `the ${TEAM_NAME[e.team]}`}` : teamLabel(e.team);
  return `${endingRole(e)} · ${side}${reason ? ` (${reason})` : ""}`;
}
/** How the ending differs from the deal, in a few quiet words; null when the seat ended as it was dealt. */
export function endingWas(e: SeatEnding): string | null {
  const parts: string[] = [];
  if (e.dealt !== e.role) parts.push(`dealt ${roleName(e.dealt)}`);
  if (e.copier && e.copier !== e.dealt) parts.push(`holds ${roleName(e.copier)} (a copy)`);
  return parts.length ? parts.join(" · ") : null;
}
/** The whole ending as one sentence, for a tooltip or a screen reader. */
export const endingSentence = (name: string, e: SeatEnding) =>
  `${name} ${e.won ? "won" : "lost"}: ended as ${endingRole(e)} ${e.team !== e.ownTeam ? "with" : "on"} ${e.team === "loner" ? "no team (a loner)" : e.team === "pyre" ? "the Pyre" : `the ${TEAM_NAME[e.team]}`}${e.dealt !== e.role ? `, dealt ${roleName(e.dealt)}` : ""}${e.copier ? `, holding the ${roleName(e.copier)} that copied it` : ""}${e.bitten ? ", bitten" : ""}${e.dead ? ", eliminated" : ""}.`;

/** How an elimination counted, in a word or two for a result tile (the full sentence is `counted.text`). */
export const countedShort = (c: Counted) =>
  c.as === "werewolf" ? "counts as Werewolf" : c.as === "centaur" ? "counts as Centaur" : c.as === "kindler" ? "counts as Kindler" : c.as === "ally" || c.as === "other" ? "counts for neither" : "not counted";

/**
 * The seats that had something of their night decided at random because they left no rule (`via: "forced"` in the
 * log), in seat order, with how many decisions each. The result names them beside the random votes.
 */
export function randomNight(log: readonly { seat: number; via: string }[]): { seat: number; count: number }[] {
  const n = new Map<number, number>();
  for (const e of log) if (e.via === "forced" && e.seat >= 0) n.set(e.seat, (n.get(e.seat) ?? 0) + 1);
  return [...n].sort((a, b) => a[0] - b[0]).map(([seat, count]) => ({ seat, count }));
}
