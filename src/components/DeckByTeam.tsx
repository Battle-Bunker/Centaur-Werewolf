/**
 * A deck listed team by team: the one design for "which cards are in this deck", shared by the lobby's deck builder
 * (src/components/Setup.tsx, which adds its search, its filters and the add/remove steppers) and the in-game roster
 * of the roles in play (src/components/RolesInPlay.tsx, read-only).
 *
 *   DeckTeamSection   a team's heading (dot, name in the team's colour, "n in the deck", how the team wins, a rule in
 *                     the team's colour) over its rows; it folds
 *   DeckRoleRow       one character: its icon with the count on the corner, name, short description, when it acts,
 *                     and whatever the caller puts at the right edge (a stepper in the lobby, "×n" otherwise)
 *   DeckByTeam        the whole read-only list for a deck: exactly the cards in it, with their counts
 */
import type { ReactNode } from "react";
import { actionName } from "../../shared/nightActions";
import { requiredCards, type MustDeal } from "../../shared/mustDeal";
import { inTurnOf, turnKey } from "../../shared/nightOrder";
import { onuOf } from "../../shared/onu";
import { ROLE, TEAM_NAME, type RoleDef, type RoleId, type Team } from "../../shared/roles";
import { rosterOf } from "../../shared/roster";
import { actsAtNight, sharesTurn, TEAM_NOTE } from "../app/teams";
import { IconMoon, IconSun } from "./icons";
import { RoleIcon } from "../cards/RoleIcon";

/** When a card acts, as the deck lists say it: at night (and in whose turn), in the day, or neither (no entry). */
export function actsWhen(r: RoleDef): string[] {
  return [
    actsAtNight(r) ? (inTurnOf(r.id) ? `Night, in the ${ROLE[inTurnOf(r.id)!].name}'s turn` : sharesTurn(r) ? `Night, in the shared turn “${actionName(turnKey(r.id)!)}”` : "Night") : null,
    r.chat || r.dayPower || r.vote ? "Day" : null,
  ].filter(Boolean) as string[];
}

export function DeckTeamSection({ team, inDeck, open, children }: { team: Team; /** Cards of this team in the deck, copies counted. */ inDeck: number; open: boolean; children: ReactNode }) {
  return (
    <details className={`deck-group team-${team}`} open={open}>
      <summary className="deck-group-head"><span className="team-pip" /><b>{TEAM_NAME[team]}</b><span className="deck-group-count">{inDeck ? `${inDeck} in the deck` : "none in the deck"}</span><span className="quiet small deck-group-note">{TEAM_NOTE[team] ?? ""}</span></summary>
      <ul className="deck">{children}</ul>
    </details>
  );
}

export function DeckRoleRow({ r, count, onOpen, trailing }: {
  r: RoleDef; count: number;
  /** What a click on the icon does (the lobby opens the role reference). The icon is a RoleIcon either way: hovering, focusing or long-pressing it shows the card in full. */
  onOpen?(): void;
  /** The right edge; "×n" when left out. */
  trailing?: ReactNode;
}) {
  const tags = actsWhen(r);
  return (
    <li className={`deck-role${count ? " is-in" : ""}${r.library === "extended" ? " is-extended" : ""}`}>
      {onOpen
        ? <button type="button" className="role-token deck-role-art" onClick={onOpen} aria-label={`${r.name}: open the role reference`}><RoleIcon role={r.id} loading="lazy" />{count > 0 && <span className="deck-role-count" aria-hidden>{count}</span>}</button>
        : <span className="role-token deck-role-art"><RoleIcon role={r.id} loading="lazy" />{count > 0 && <span className="deck-role-count" aria-hidden>{count}</span>}</span>}
      <div className="deck-role-text">
        <b>{r.name}{r.twinOf && <span className="twin-tag" title={`A shadow twin of the ${ROLE[r.twinOf]?.name}`}>twin</span>}{r.library === "extended" && <span className="lib-tag" title="In the extended library: playable, but outside the lean primary set">extended</span>}{onuOf(r.id) && <span className="lib-tag onu-tag" title={`In One Night Ultimate Werewolf: ${onuOf(r.id)!.name}`}>ONU: {onuOf(r.id)!.name}</span>}</b>
        <span className="quiet">{r.blurb}</span>
        {tags.length > 0 && <span className="deck-role-tags">{tags.map(t => <span key={t} className="mini-tag">{t.startsWith("Night") ? <IconMoon size={11} /> : <IconSun size={11} />}{t}</span>)}</span>}
      </div>
      {trailing ?? <span className="stepper-n" aria-label={`${count} in the deck`}>{count ? `×${count}` : ""}</span>}
    </li>
  );
}

/** A team's required cards (shared/mustDeal.ts), stated to whoever cannot change them. */
export const MustDealNote = ({ roles }: { roles: readonly RoleId[] }) => (
  <li className="must-deal is-set"><span className="must-deal-label"><b>{roles.length === 1 ? `At least one ${ROLE[roles[0]].name} is dealt to a player` : "At least one of these is dealt to a player"}</b>{roles.length > 1 && <span>{roles.map(id => ROLE[id].name).join(", ")}</span>}</span></li>
);

/** A deck, read-only: every card in it, by team, with its count and the team's required cards. Reads the deck as a multiset (shared/roster.ts). */
export function DeckByTeam({ deck, mustDeal }: { deck: readonly RoleId[]; mustDeal?: MustDeal | null }) {
  const required = requiredCards(deck, mustDeal);
  return (
    <div className="deck-builder">
      {rosterOf(deck).teams.map(t => (
        <DeckTeamSection key={t.team} team={t.team} inDeck={t.total} open>
          {required.filter(r => r.team === t.team).map(r => <MustDealNote key="must" roles={r.roles} />)}
          {t.entries.map(e => <DeckRoleRow key={e.role} r={ROLE[e.role]} count={e.count} />)}
        </DeckTeamSection>
      ))}
    </div>
  );
}
