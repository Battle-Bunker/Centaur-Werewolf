/**
 * The roles in play: every character in this game's deck and how many copies exist, by team, on screen through the
 * night, the day, the vote and the result (docs/design/roles-in-play.md).
 *
 *   RolesInPlay         a rail docked under the table: the teams in the deck builder's order and colours, each with
 *                       its count and its characters as icons (hover, focus or tap one for the full card). It folds
 *                       to a one-line summary, remembered per viewer; on a phone it is always that summary.
 *   RolesInPlayDialog   the full list, the same component as the lobby's deck (DeckByTeam), read-only: a dialog on a
 *                       wide screen, a sheet from the bottom on a phone. Command `ui.showInPlay` (D).
 *
 * Everything here reads the deck as a multiset (shared/roster.ts) and nothing else: no seat, no centre card, no chat.
 * The deck cannot change after the deal (every setup command is lobby-only), so the room's deck IS this game's.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { COMMAND } from "../../shared/commands";
import { ROLE, TEAM_NAME } from "../../shared/roles";
import { rosterOf } from "../../shared/roster";
import { useApp, type View } from "../app/store";
import { teamShort } from "../app/teams";
import { CommandButton } from "./bits";
import { DeckByTeam } from "./DeckByTeam";
import { IconBook } from "./icons";
import { Modal } from "./RoleBook";
import { RoleIcon } from "../cards/RoleIcon";

const KEY = "cw.inplay";
const readOpen = () => { try { return localStorage.getItem(KEY) !== "closed"; } catch { return true; } };
const saveOpen = (open: boolean) => { try { localStorage.setItem(KEY, open ? "open" : "closed"); } catch { /* private mode: not remembered */ } };
/** Below this width the rail is the one-line summary that opens the sheet (a phone, or a very narrow table). */
const NARROW = 640;

/** "9 cards: 6 players + 3 centre". */
const countWords = (v: View, total: number) => { const players = v.players.length; return `${total} cards: ${players} players + ${Math.max(0, total - players)} centre`; };

export function RolesInPlay() {
  const { view, exec } = useApp();
  const box = useRef<HTMLElement>(null), track = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(readOpen);
  const [width, setWidth] = useState(0);
  const [tight, setTight] = useState(false);
  const inGame = !!view?.game;
  const deck = view?.settings.deck ?? [];
  const deckKey = deck.join();
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el); setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [inGame]);
  const narrow = width > 0 && width < NARROW;
  const full = open && !narrow;
  // Names beside the icons when they fit on one line; icons alone (names on hover) when they do not.
  useLayoutEffect(() => {
    const el = track.current;
    if (!el || !full) return;
    el.classList.remove("is-tight");
    const over = el.scrollWidth > el.clientWidth + 1;
    el.classList.toggle("is-tight", over);
    setTight(over);
  }, [width, deckKey, full]);
  if (!view || !inGame) return null;
  const roster = rosterOf(deck);
  const toggle = () => setOpen(o => { saveOpen(!o); return !o; });
  const show = () => void exec("ui.showInPlay");
  return (
    <section className={`inplay${full ? " is-open" : " is-folded"}${narrow ? " is-narrow" : ""}`} ref={box} aria-label="Roles in play">
      <button type="button" className="inplay-summary" onClick={show} title={`${COMMAND["ui.showInPlay"].tooltip} Open the full list (D).`} data-command="ui.showInPlay">
        <span className="inplay-title">Roles in play</span>
        <span className="inplay-total" aria-label={countWords(view, roster.total)}>{narrow ? roster.total : countWords(view, roster.total)}</span>
      </button>
      <div className={`inplay-track${tight && full ? " is-tight" : ""}`} ref={track}>
        {roster.teams.map(t => (
          <div key={t.team} className={`inplay-team team-${t.team}`} role="group" aria-label={`${TEAM_NAME[t.team]}: ${t.total} card${t.total === 1 ? "" : "s"}`}>
            <span className="inplay-team-head" title={`${TEAM_NAME[t.team]}: ${t.total} in the deck`}>
              <span className="team-pip" aria-hidden /><b>{narrow ? teamShort(t.team)[0] : teamShort(t.team)}</b><span className="inplay-team-n">{t.total}</span>
            </span>
            {full && (
              <ul className="inplay-roles">
                {t.entries.map(e => (
                  <li key={e.role}>
                    <span className="role-token inplay-token"><RoleIcon role={e.role} loading="lazy" />{e.count > 1 && <span className="deck-role-count" aria-hidden>{e.count}</span>}</span>
                    <span className="inplay-name">{ROLE[e.role].name}</span>
                    {e.count > 1 && <span className="inplay-x" aria-hidden>×{e.count}</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {!narrow && (
        <button type="button" className="icon-btn inplay-toggle" onClick={toggle} aria-expanded={open} aria-label={open ? "Fold the roles in play to one line" : "Show every role in play on the rail"} title={open ? "Fold to one line (gives the table more room)" : "Show every role on the rail"}>
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={open ? "M3.5 6l4.5 4.5L12.5 6" : "M3.5 10L8 5.5l4.5 4.5"} /></svg>
        </button>
      )}
    </section>
  );
}

export function RolesInPlayDialog() {
  const { view, setDialog } = useApp();
  if (!view) return null;
  const deck = view.settings.deck, total = rosterOf(deck).total, players = view.players.length, centre = Math.max(0, total - players);
  return (
    <Modal onClose={() => setDialog(null)} className="inplay-sheet" labelledBy="inplay-title">
      <header className="modal-head">
        <div className="eyebrow">This game</div>
        <h2 id="inplay-title">Roles in play</h2>
      </header>
      <div className="inplay-sheet-body">
        <div className="section-head">
          <h3 className="section-title">Deck</h3>
          <span className="meter is-ok" aria-label={countWords(view, total)}>
            <span className="meter-text"><b>{total}</b> cards</span>
            <span className="meter-bar"><span /></span>
          </span>
        </div>
        <p className="quiet small">One card per player plus {centre} for the centre: {players} players + {centre} centre. Every card below was dealt, to a player or face down to the centre; a count is how many copies exist. Hover or tap a card's picture for its full rule.</p>
        <DeckByTeam deck={deck} mustDeal={view.settings.mustDeal} />
        <div className="inplay-sheet-foot"><CommandButton id="ui.showRoles" variant="quiet" icon={<IconBook size={16} />}>Every role in the game</CommandButton></div>
      </div>
    </Modal>
  );
}
