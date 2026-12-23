/**
 * The roles in play: every character in this game's deck and how many copies exist, by team, on screen through the
 * night, the day, the vote and the result (docs/design/roles-in-play.md).
 *
 *   RolesInPlay         a rail docked under the table, holding the suspicion tokens (Tokens.tsx) as piles: for each
 *                       team, in the deck builder's order and colours, the team's own token and one per character.
 *                       A token is dragged from its pile onto a player or a centre card, and back to take it away.
 *                       On a pile's corner "x/n": the places the viewer has put that token, of the copies in the
 *                       deck. Hover, focus or tap a token for the full card, or for how the team wins. The rail
 *                       folds to a one-line summary, remembered per viewer.
 *   RolesInPlayDialog   the full list, the same component as the lobby's deck (DeckByTeam), read-only: a dialog on a
 *                       wide screen, a sheet from the bottom on a phone. Command `ui.showInPlay` (D).
 *
 * Everything here reads the deck as a multiset (shared/roster.ts) and the viewer's own tokens, and nothing else: no
 * seat, no centre card, no chat.
 * The deck cannot change after the deal (every setup command is lobby-only), so the room's deck IS this game's.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { COMMAND } from "../../shared/commands";
import { TEAM_NAME } from "../../shared/roles";
import { rosterOf } from "../../shared/roster";
import { useApp, type View } from "../app/store";
import { teamShort } from "../app/teams";
import { CommandButton } from "./bits";
import { DeckByTeam } from "./DeckByTeam";
import { IconBook } from "./icons";
import { Modal } from "./RoleBook";
import { canToken, useTokenBoard } from "../app/tokenBoard";
import { PileToken, tokenSizeVar } from "./Tokens";
import { TeamPreview } from "./TeamPreview";
import { teamToken, tokenName } from "../../shared/suspicions";

const KEY = "cw.inplay";
const readOpen = () => { try { return localStorage.getItem(KEY) !== "closed"; } catch { return true; } };
const saveOpen = (open: boolean) => { try { localStorage.setItem(KEY, open ? "open" : "closed"); } catch { /* private mode: not remembered */ } };
/** Below this width (a phone, or a very narrow table) the rail's title is a small button and the piles scroll sideways. */
const NARROW = 640;

/** "9 cards: 6 players + 3 centre". */
const countWords = (v: View, total: number) => { const players = v.players.length; return `${total} cards: ${players} players + ${Math.max(0, total - players)} centre`; };

/** One pile: the token, how many of it are out, and its name where there is room. */
function Pile({ token, n, out, carry }: { token: string; n: number; out: number; carry: boolean }) {
  const name = tokenName(token);
  const said = `${name}: ${n} in the deck${carry ? `, your token on ${out} ${out === 1 ? "place" : "places"}` : ""}`;
  return (
    <li className="inplay-pile">
      <span className="inplay-token">
        <PileToken token={token} depth={Math.max(0, Math.min(3, n - out) - 1)} carry={carry} label={said} />
        <span className={`pile-count${out > n ? " is-over" : out === n ? " is-all" : ""}`} aria-hidden>{carry ? `${out}/${n}` : n}</span>
      </span>
      <span className="inplay-name" aria-hidden>{name}</span>
    </li>
  );
}

export function RolesInPlay() {
  const { view, exec } = useApp();
  const { tokens } = useTokenBoard();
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
  const full = open;
  // Names beside the icons when they fit on one line; icons alone (names on hover) when they do not.
  useLayoutEffect(() => {
    const el = track.current;
    if (!el || !full) return;
    el.classList.remove("is-tight");
    const over = el.scrollWidth > el.clientWidth + 1;
    el.classList.toggle("is-tight", over);
    setTight(over);
  }, [width, deckKey, full]);
  // The piles run off a rail too short for them: a mouse wheel moves along it, as a finger does.
  useEffect(() => {
    const el = track.current;
    if (!el || !full) return;
    const wheel = (e: WheelEvent) => { if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); el.scrollLeft += e.deltaY; } };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [full, inGame]);
  if (!view || !inGame) return null;
  const carry = canToken(view), placed = Object.values(tokens);
  const out = (token: string) => placed.filter(there => there.includes(token)).length;
  const roster = rosterOf(deck);
  const toggle = () => setOpen(o => { saveOpen(!o); return !o; });
  const show = () => void exec("ui.showInPlay");
  return (
    <section className={`inplay${full ? " is-open" : " is-folded"}${narrow ? " is-narrow" : ""}`} ref={box} aria-label="Roles in play" data-token-bar style={tokenSizeVar(width)}>
      <button type="button" className="inplay-summary" onClick={show} title={`${COMMAND["ui.showInPlay"].tooltip} Open the full list (D).`} data-command="ui.showInPlay">
        <span className="inplay-title">{narrow && full ? "Roles" : "Roles in play"}</span>
        <span className="inplay-total" aria-label={countWords(view, roster.total)}>{narrow ? (full ? `${roster.total} cards` : roster.total) : countWords(view, roster.total)}</span>
      </button>
      <div className={`inplay-track${tight && full ? " is-tight" : ""}`} ref={track}>
        {roster.teams.map(t => (
          <div key={t.team} className={`inplay-team team-${t.team}`} role="group" aria-label={`${TEAM_NAME[t.team]}: ${t.total} card${t.total === 1 ? "" : "s"}`}>
            {full ? (
              <ul className="inplay-roles">
                <Pile token={teamToken(t.team)} n={t.total} out={out(teamToken(t.team))} carry={carry} />
                {t.entries.map(e => <Pile key={e.role} token={e.role} n={e.count} out={out(e.role)} carry={carry} />)}
              </ul>
            ) : (
              <span className="inplay-team-head" title={`${TEAM_NAME[t.team]}: ${t.total} in the deck`}>
                <span className="team-pip" aria-hidden /><b>{narrow ? teamShort(t.team)[0] : teamShort(t.team)}</b><span className="inplay-team-n">{t.total}</span>
              </span>
            )}
          </div>
        ))}
      </div>
      <button type="button" className="icon-btn inplay-toggle" onClick={toggle} aria-expanded={open} aria-label={open ? "Fold the roles in play to one line" : "Show every role in play on the rail"} title={open ? "Fold to one line (gives the table more room)" : "Show every role on the rail"}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={open ? "M3.5 6l4.5 4.5L12.5 6" : "M3.5 10L8 5.5l4.5 4.5"} /></svg>
      </button>
      <TeamPreview v={view} />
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
