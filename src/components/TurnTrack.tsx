/**
 * The night's order, the same for everyone: every entry (a night action) in the order in force. The night is one
 * planning phase and then resolves at once, so during the night the track shows the planning time left and the order
 * the night will resolve in; in the lobby it previews that order (the table's own, if set).
 */
import { useRef, type ReactNode } from "react";
import { nightTurns } from "../../shared/engine";
import { ROLE } from "../../shared/roles";
import { NIGHT_ACTION } from "../../shared/nightActions";
import { copiesOf, entryAction, entryCopy } from "../../shared/nightOrder";
import { useApp, useNow } from "../app/store";
import { rolesInTurn } from "../app/teams";
import { IconMoon } from "./icons";
import { thumbSrc as art } from "../cards/RoleArt";

export function TurnTrack() {
  const { view } = useApp();
  const now = useNow(250);
  const list = useRef<HTMLOListElement>(null);
  const game = view?.game;
  if (!view) return null;
  if (view.phase === "lobby") {
    const order = nightTurns(view.settings.deck, view.settings.nightOrder);
    if (!order.length) return null;
    return (
      <div className="track track-preview" aria-label="The order the night will run in">
        <span className="track-label">Night order</span>
        <ol className="track-turns" ref={list}>
          <li className="turn is-next"><span className="turn-glyph"><IconMoon size={14} /></span><span className="turn-name">Dusk</span></li>
          {order.map(a => <TurnFace key={a} action={a} deck={view.settings.deck} className="turn is-next" />)}
        </ol>
      </div>
    );
  }
  if (view.phase !== "night" || !game) return null;
  // The night is one planning phase, then resolves at once: the track shows the time left and the order it will resolve in.
  const frac = Math.min(1, Math.max(0, (now - game.planStartsAt) / Math.max(1, game.planEndsAt - game.planStartsAt)));
  return (
    <div className="track track-plan" aria-label="The night: planning, then it resolves in this order">
      <span className="track-label">Planning <b className="mono">{Math.max(0, Math.ceil((game.planEndsAt - now) / 1000))}s</b><span className="track-bar" aria-hidden><i style={{ transform: `scaleX(${frac})` }} /></span></span>
      <ol className="track-turns" ref={list}>
        {game.order.map(e => <TurnFace key={e} action={e} deck={view.settings.deck} className="turn is-next" />)}
      </ol>
    </div>
  );
}

/** One entry of the night order: its night action, and the cards of the deck that perform it (never who holds them). */
function TurnFace({ action: entry, deck, className, current, children }: { action: string; deck: string[]; className: string; current?: boolean; children?: ReactNode }) {
  const action = entryAction(entry), all = rolesInTurn(action, deck), a = NIGHT_ACTION[action];
  const n = entryCopy(entry) === null ? copiesOf(action, deck) : 1;
  return (
    <li className={`${className}${all.length > 1 ? " is-shared" : ""}`} aria-current={current ? "step" : undefined}
      title={`${a?.name ?? action}: ${a?.description ?? ""}\nPerformed by: ${all.map(r => ROLE[r]?.name ?? r).join(", ")}${n > 1 ? ` (${a?.group ? "together, as one group" : `a stack of ${n} cards`})` : ""}.`}>
      <span className="turn-arts">{all.slice(0, 3).map(r => <img key={r} src={art(r)} alt="" />)}</span>
      <span className="turn-name">{a?.name ?? action}{n > 1 && <i className="turn-kin"> ×{n}</i>}</span>
      {children}
    </li>
  );
}
