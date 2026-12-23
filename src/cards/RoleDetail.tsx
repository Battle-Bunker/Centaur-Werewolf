/**
 * A role in FULL: its printed card beside the complete description of what the card does (the full rule, its team,
 * its night actions and when they act, and every other power). It is the one long form of a role: the roles gallery's
 * detail pane shows it, and so does the preview that every role icon opens (RoleIcon.tsx, rolePreview.tsx).
 *
 * It reads only the public definition of the character (shared/roles.ts, shared/nightActions.ts): it takes a role id
 * and nothing about a table, so it cannot say who holds a card or what happened. The gallery adds its one
 * table-specific line (the order in force at this table) through `atNight`.
 */
import type { ReactNode } from "react";
import { NIGHT_ACTION, NIGHT_PHASES } from "../../shared/nightActions";
import { inTurnOf } from "../../shared/nightOrder";
import { onuOf } from "../../shared/onu";
import { ROLE, TEAM_NAME, roleName, type RoleDef, type RoleId } from "../../shared/roles";
import { ordinal } from "../../shared/text";
import { ROSTER_TURNS, rolesInTurn } from "../app/teams";
import { CardFace } from "./RoleArt";

const CHAT_WORDS: Record<string, string> = {
  signed: "Once, posts a message the game seals as sent by the player dealt this card.",
  report: "Once, posts a sealed report the game writes from its night look.",
  forge: "Once, posts a message under another role's seal, identical to a real one until the game ends.",
  unsigned: "Once, posts a message with no name on it.",
};
const DAY_WORDS: Record<string, string> = {
  cut: "Once, cuts a player off for a while, exactly as if their connection dropped. Only the results reveal it.",
  swap: "Under the day-swap rule: queues a secret swap of two other players' cards, made as the vote ends.",
};
const phaseName = (id: string) => NIGHT_PHASES.find(p => p.id === id)?.name ?? id;

/** When a loner wins, by its win rule. */
export const WIN_TEXT: Record<NonNullable<RoleDef["win"]>, string> = {
  markEliminated: "If the seat it marked is eliminated and its holder is not.",
  markWins: "Exactly when the seat it bonded to wins.",
  eliminated: "If its holder is eliminated.",
  drawsVotes: "If at least two players vote for its holder and its holder is not eliminated.",
};

export function RoleDetail({ role, atNight, headingId }: {
  role: RoleId;
  /** One more sentence for the "At night" entry (the gallery's "At this table: 3rd of 7 turns"). */
  atNight?: ReactNode;
  /** An id for the role's name, for whatever labels itself by it. */
  headingId?: string;
}) {
  const r = ROLE[role];
  if (!r) return null;
  const onu = onuOf(role);
  const actions = (r.night ?? []).map(a => NIGHT_ACTION[a]).filter(Boolean);
  return (
    <div className="role-detail">
      <CardFace role={role} className="role-detail-face" />
      <div className="role-detail-text">
        <h3 id={headingId}>{r.name}</h3>
        <span className={`team-badge team-${r.team}`}><span className="team-pip" aria-hidden />{TEAM_NAME[r.team]}</span>
        <p className="role-detail-rule">{r.rules}</p>
        <dl>
          <dt>At night</dt>
          <dd>
            {actions.length === 0 ? <span>Sleeps through the night.</span> : actions.map(a => {
              const at = ROSTER_TURNS.indexOf(a.id), kin = rolesInTurn(a.id).filter(x => x !== r.id);
              return (
                <span key={a.id} className="role-detail-action">
                  <span><b>{a.name}</b> <i>· {phaseName(a.phase)}{a.group ? " · all its performers together" : ""}</i></span>
                  <span>{a.description}</span>
                  <span className="role-detail-when">
                    {at >= 0 && <>By default, {ordinal(at + 1)} of the roster's {ROSTER_TURNS.length} night turns{inTurnOf(r.id) && !a.group ? `, the ${roleName(inTurnOf(r.id)!)}'s turn (a shadow twin)` : ""}. </>}
                    {kin.length > 0 && <>Also in this turn: {kin.map(roleName).join(", ")}.</>}
                  </span>
                </span>
              );
            })}
            {atNight && <span className="role-detail-when">{atNight}</span>}
          </dd>
          {r.steps && r.steps.length > 0 && <><dt>Steps</dt><dd>{r.steps.map(s => `${s.title}${s.optional ? " (may decline)" : ""}`).join(" → ")}</dd></>}
          {r.looksAs && <><dt>When looked at</dt><dd>Shows as a {roleName(r.looksAs)} (except to the Werewolf team).</dd></>}
          {r.vote && <><dt>At the vote</dt><dd>{r.vote.weight ? `Whoever holds it votes ${r.vote.weight === 2 ? "twice" : `${r.vote.weight} times`}.` : r.vote.takesTargetDown ? "If eliminated, takes their vote target down too." : r.vote.spared ? "Whoever holds it can be eliminated without counting against the Centaurs." : r.vote.turnsWolf ? "If a player holding a Werewolf card votes for whoever holds it, it becomes a Werewolf." : r.vote.immune ? "Whoever holds it cannot be eliminated." : r.vote.breaksTie ? "If the vote ties for the most, whoever holds it decides: only the tied seat they voted for falls." : "Protects whoever they vote for."}</dd></>}
          {r.chat && <><dt>In the day</dt><dd>{CHAT_WORDS[r.chat] ?? r.chat}</dd></>}
          {r.dayPower && <><dt>In the day</dt><dd>{DAY_WORDS[r.dayPower] ?? r.dayPower}</dd></>}
          {r.decoy && <><dt>If eliminated</dt><dd>Its team wins the main result outright.</dd></>}
          {r.heir && <><dt>At dawn</dt><dd>Becomes {r.heir === "werewolf" ? "a Werewolf" : "a Phoenix"} if no player holds one.</dd></>}
          {r.win && <><dt>Wins</dt><dd>{WIN_TEXT[r.win]}</dd></>}
          {onu && <><dt>In One Night</dt><dd><span className="onu-name">{onu.name}</span>{onu.differs ? ` ${onu.differs}` : ""}</dd></>}
          {r.max < 12 && <><dt>Copies</dt><dd>Up to {r.max} in a deck.</dd></>}
        </dl>
      </div>
    </div>
  );
}
