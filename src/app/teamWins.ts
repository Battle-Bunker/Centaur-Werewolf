/**
 * How each team wins at THIS table, in a few plain sentences: what the team tokens in the bar say on hover. Read off
 * the deck and the table's rules, and mirroring `resolveVote` (shared/engine.ts); a line is left out when nothing in
 * the deck could make it matter.
 */
import { WIN_TEXT } from "../cards/RoleDetail";
import { ROLE, type RoleId, type Team } from "../../shared/roles";
import type { Rules } from "../../shared/settings";

export function teamWins(team: Team, deck: readonly RoleId[], rules: Rules): string[] {
  const cards = [...new Set(deck)].map(r => ROLE[r]).filter(Boolean);
  const pyre = cards.some(r => r.team === "pyre"), phoenix = cards.some(r => r.tags.includes("phoenix") || r.heir === "phoenix");
  const kindler = cards.some(r => r.team === "pyre" && !r.tags.includes("phoenix"));
  const hunt = pyre && rules.kindlerHunt, fallback = rules.pyreFallback === "kindler" && kindler;
  const lines: (string | false)[] =
    team === "werewolf" ? [
      "Wins if no Werewolf is eliminated.",
      rules.bloodPrice && "Blood Price: also wins if at least as many Centaurs as Werewolves are eliminated.",
      cards.some(r => r.team === "werewolf" && !r.tags.includes("wolf") && !r.decoy) && "The Werewolves' allies win with them but are not Werewolves: eliminating an ally does not count, unless no player holds a Werewolf card.",
      ...cards.filter(r => r.decoy && r.team === "werewolf").map(r => `Wins outright if the ${r.name} is eliminated.`),
      rules.burningDeniesWolves && (phoenix || fallback) && "Cannot win if the Pyre gets its burning.",
      rules.kindlerDeathVoids && phoenix && kindler && "Does not win if a Kindler is eliminated, no Werewolf is, and a player holds a Phoenix.",
    ]
    : team === "centaur" ? [
      rules.bloodPrice ? "Wins if more Werewolves than Centaurs are eliminated (the Blood Price)." : "Wins if at least one Werewolf is eliminated.",
      hunt && `If nobody is on the Werewolf team, wins by eliminating ${rules.bloodPrice ? "more Kindlers than Centaurs" : "a Kindler"}${phoenix ? " without eliminating a Phoenix. If there are no Kindlers either, it only has to spare the Phoenix" : ""}.`,
      `If nobody is on the Werewolf team${hunt ? " or in the Pyre" : ""}, wins if nobody is eliminated.`,
    ]
    : team === "pyre" ? [
      phoenix && "Wins if a player holding a Phoenix is eliminated: the burning.",
      fallback && `If no player holds a Phoenix, wins if a Kindler is eliminated${hunt ? "; but if nobody is on the Werewolf team either, wins if no Kindler is" : ""}.`,
      "Everyone in the Pyre wins together, eliminated or not. The Centaurs can win alongside them if a Werewolf falls too.",
    ]
    : [
      "Each loner wins or loses alone, whichever team wins.",
      ...cards.filter(r => r.team === "loner" && r.win).map(r => `${r.name}: ${WIN_TEXT[r.win!].charAt(0).toLowerCase()}${WIN_TEXT[r.win!].slice(1)}`),
    ];
  return lines.filter((l): l is string => !!l);
}
