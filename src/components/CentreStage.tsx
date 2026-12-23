/**
 * The middle of the table: what is happening now (the lobby's deck, the night turn with its art and clock, the day's
 * vote, the verdict) above the face-down centre cards.
 */
import { useLayoutEffect, useMemo, useRef, useState, type Ref } from "react";
import { countLine, deckProblem } from "../../shared/engine";
import { ROLE, roleName, slotKey, type RoleId, type Slot } from "../../shared/roles";
import type { Marker } from "../app/knowledge";
import { useApp, useNow, type Picker } from "../app/store";
import { digits } from "../app/countdown";
import { shownSlots } from "../app/knowledge";
import { myNight } from "../app/night";
import { isCopier, teamShort } from "../app/teams";
import { Card, CommandButton, CountdownRing } from "./bits";
import { IconCheck, IconEye, IconHand, IconMoon, IconSun, IconVote } from "./icons";
import { Pin } from "./Pin";
import { TokenTag, TokenTray } from "./Tokens";
import { tokenKey, tokenName } from "../../shared/suspicions";
import { CardBack, RoleIcon } from "../cards/RoleIcon";

interface Props { w: number; h: number; pick: Picker | null; legal(s: Slot): boolean; order(s: Slot): number; markers: Record<string, Marker[]>; fresh: boolean; lead: number;
  /** The viewer's private tokens by place (Tokens.tsx), and how to open a centre card's menu (absent: tokens cannot be changed now). */
  tokens: Record<string, string[]>; /** Whether they can be moved now, and their size. */ tokening: boolean; tok: number; onTokens?: (s: Slot) => void }

export function CentreStage({ w, h, pick, legal, order, markers, fresh, lead, tokens, tokening, tok, onTokens }: Props) {
  const { view } = useApp();
  const v = view!;
  const game = v.game, final = game?.final ?? null;
  const count = final ? final.center.length : v.settings.centerCount;
  const compact = h < 230 || w < 280;
  // At the end the verdict takes the height its words need (measured), and the centre cards get the rest.
  const verdictBox = useRef<HTMLDivElement>(null);
  const [verdictH, setVerdictH] = useState(0);
  const ended = !!final;
  useLayoutEffect(() => {
    const el = verdictBox.current;
    if (!ended || !el) return;
    const ro = new ResizeObserver(() => setVerdictH(el.offsetHeight));
    ro.observe(el); setVerdictH(el.offsetHeight);
    return () => ro.disconnect();
  }, [ended]);
  const pinRows = final || compact ? 0 : (Array.from({ length: count }, (_, i) => (markers[`c${i}`] ?? []).some(m => m.tone !== "shown")).some(Boolean) ? 1 : 0);
  // A caption may take two lines (a role's name in full, at the end).
  const capH = compact ? 0 : final ? 36 : 22;
  // The cards come first: they are what a player clicks at night (as big as a seat's card or bigger). The stage gets
  // what is left after the cards have a good size (84px), between a compact strip and 150px.
  const perRow1 = count, perRow2 = Math.ceil(count / 2);
  const want = compact ? 64 : 84;
  const rowsWanted = count > 3 && (w - (perRow1 - 1) * 10) / perRow1 < want ? 2 : 1;
  const gapX = 10;
  const fit = (cardsOnly: boolean) => {
    const hintH = pick?.hint && !cardsOnly ? (compact ? 16 : 30) : 0;
    const needCards = rowsWanted * (want + capH + 6) + pinRows * 22 + hintH + (compact ? 6 : 18);
    const stageH = final ? (verdictH || Math.round(h * 0.5)) : cardsOnly ? 0 : Math.round(Math.max(compact ? 48 : 64, Math.min(compact ? 64 : 150, h * 0.4, h - needCards)));
    const room = h - stageH - hintH - pinRows * 22 - (compact ? 6 : 18);
    const oneRow = Math.min((w - (perRow1 - 1) * gapX) / perRow1, room - capH - 6);
    const twoRow = Math.min((w - (perRow2 - 1) * gapX) / perRow2, (room - 10) / 2 - capH - 6);
    const rows = count > 3 && (twoRow > oneRow * 1.15 || (compact && count > 4)) ? 2 : 1;
    const cardSize = Math.max(22, Math.floor(Math.min(final ? 128 : 120, rows === 1 ? oneRow : twoRow)));
    return { stageH, rows, cardSize, cardsOnly };
  };
  // Choosing a centre card when the middle is too small for a good card (a phone): the cards take the whole middle. The
  // night's clock is in the turn track above, and the hint is repeated beside the same choice in the panel.
  const pickingCentre = !!pick && !final && Array.from({ length: count }, (_, i) => legal({ k: "c", i })).some(Boolean);
  const usual = fit(false);
  const { stageH, rows, cardSize, cardsOnly } = pickingCentre && usual.cardSize < 72 ? fit(true) : usual;

  if (!game) return <LobbyCentre w={w} h={h} />;
  return (
    <div className={`stage-col${compact ? " is-compact" : ""}`} style={{ ["--stage-h" as string]: `${stageH}px` }}>
      {!cardsOnly && <div className="stage-now" style={final ? undefined : { height: stageH }}>
        {final ? <Verdict compact={compact} width={w} boxRef={verdictBox} /> : v.phase === "day" ? <DayNow size={stageH} compact={compact} /> : v.phase === "vote" ? <VoteNow size={stageH} compact={compact} /> : <NightNow size={stageH} compact={compact} />}
      </div>}
      <div className={`centre-cards rows-${rows}`} style={{ ["--csz" as string]: `${cardSize}px`, ["--per-row" as string]: rows === 2 ? Math.ceil(count / 2) : count }}>
        {Array.from({ length: count }, (_, i) => {
          const s: Slot = { k: "c", i };
          const role: RoleId | null = final ? final.center[i] : null;
          const marks = markers[slotKey(s)] ?? [];
          const own = marks.filter(m => m.tone !== "shown");
          const shown = game.shown.filter(x => shownSlots(x).some(s => s.k === "c" && s.i === i));
          const o = order(s);
          const mine = final ? [] : tokens[tokenKey(s)] ?? [];
          // While a centre card is being chosen for the night, a click chooses it; its tokens still show.
          const mark = onTokens && !final && !legal(s) ? () => onTokens(s) : undefined;
          const inner = (
            <>
              <span className={`centre-card-face${fresh ? " is-dealt" : ""}`} style={{ ["--deal" as string]: `${i * 70}ms` }}>
                <Card role={role} size={cardSize} label={role ? `Centre ${i + 1}: ${ROLE[role].name}` : `Centre card ${i + 1}, face down`} flipDelay={final ? lead + 200 + i * 180 : 0} />
                {!final && shown.length > 0 && <span className="shown-ghost"><RoleIcon role={shown[shown.length - 1].role} label={shownTitle(shown[shown.length - 1])} /></span>}
                {o >= 0 && <span className="pick-badge">{pick?.ordered ? o + 1 : <IconCheck size={14} strokeWidth={3} />}</span>}
                {mark && <TokenTag name={`Centre ${i + 1}`} onOpen={mark} />}
                {tokening && <TokenTray at={s} tokens={mine} name={`Centre ${i + 1}`} width={cardSize - 6} size={tok} onOpen={mark} />}
              </span>
              {!compact && cardSize >= 44 && (!final && shown.length
                ? <span className="card-caption is-shown" title={shownTitle(shown[shown.length - 1])}><IconEye size={12} /> {shown.length > 1 ? `${shown.length} claims` : `1 of 2: ${roleName(shown[shown.length - 1].role)}?`}</span>
                : <span className="card-caption">{role ? ROLE[role].name : `Centre ${i + 1}`}</span>)}
              {!final && !compact && own.length > 0 && <span className="pins pins-centre">{own.slice(-1).map((m, k) => <Pin key={k} m={{ ...m, title: own.map(x => x.title).join(" ") }} />)}</span>}
            </>
          );
          const label = `Centre card ${i + 1}${marks.length ? `. ${marks.map(m => m.title).join(" ")}` : ""}${mine.length ? `. Your tokens: ${mine.map(tokenName).join(", ")}` : ""}`;
          const drop = tokening ? tokenKey(s) : undefined;
          return legal(s)
            ? <button key={i} type="button" data-token-drop={drop} className={`centre-card is-legal${o >= 0 ? " is-chosen" : ""}`} onClick={() => pick!.onPick(s)} aria-pressed={o >= 0} aria-label={`${o >= 0 ? "Chosen: " : "Choose "}${label}`}>{inner}</button>
            : <div key={i} data-token-drop={drop} className={`centre-card${o >= 0 ? " is-chosen" : ""}${mark ? " is-markable" : ""}${cardSize < 72 ? " is-small" : ""}`} role="group" aria-label={label} data-token-place={mark ? "" : undefined} onClick={mark}>{inner}</div>;
        })}
      </div>
      {pick?.hint && !cardsOnly && <p className={`stage-hint${compact ? " is-compact" : ""}`} aria-live="polite">{pick.hint}</p>}
    </div>
  );
}

const shownTitle = (x: { role: RoleId; by: RoleId; atDawn: boolean }) => `Proclaimed${x.atDawn ? " at dawn" : ""} as the ${roleName(x.by)}'s: at least one of two centre cards (this one among them) is ${roleName(x.role)}. Not proof: a forger may have made it, and the cards may have moved since.`;

function NightNow({ size, compact }: { size: number; compact: boolean }) {
  const { view } = useApp();
  const now = useNow(500);
  const v = view!, game = v.game!, mine = game.mine;
  const n = myNight(v);
  const ring = compact ? Math.max(44, Math.min(size - 6, 64)) : Math.max(56, Math.min(size - 8, 128));
  const left = Math.max(0, Math.ceil((game.planEndsAt - now) / 1000));
  const copyFirst = !!mine && isCopier(mine.dealt) && !n?.became;
  const sub = !mine ? "You are watching this round."
    : mine.planReady ? "Ready. The night plays when everyone is."
    : copyFirst ? "Copy a card first, then write its rules."
    : n?.open ? "Write your rules. It all plays at once."
    : "Nothing to decide tonight.";
  return (
    <div className={`now now-night${n?.open && !mine?.planReady ? " is-mine" : ""}${compact ? " is-compact" : ""}`}>
      <CountdownRing from={game.planStartsAt} until={game.planEndsAt} size={ring} label="Planning time left">
        <IconMoon size={ring * 0.42} strokeWidth={1.3} />
      </CountdownRing>
      <div className="now-text">
        <span className="eyebrow">Night · planning · <span className="mono">{left}s</span></span>
        <h3>Plan your night</h3>
        {!compact && <p>{sub}</p>}
        {mine && !compact && <CommandButton id="night.ready" args={{ ready: !mine.planReady }} variant={mine.planReady ? "quiet" : "primary"}>{mine.planReady ? "Not ready after all" : "I am ready"}</CommandButton>}
      </div>
    </div>
  );
}

function DayNow({ size, compact }: { size: number; compact: boolean }) {
  const { view } = useApp();
  const now = useNow(250);
  const v = view!, game = v.game!, mine = game.mine;
  const humans = v.players.filter(p => !p.bot);
  const ready = humans.filter(p => game.ready[p.seat]).length;
  const ring = compact ? Math.max(44, Math.min(size - 6, 64)) : Math.max(56, Math.min(size - 8, 116));
  const ends = game.dayEndsAt ?? now;
  const left = Math.max(0, Math.ceil((ends - now) / 1000));
  const meReady = !!mine && !!game.ready[mine.seat];
  return (
    <div className={`now now-day${compact ? " is-compact" : ""}`}>
      <CountdownRing from={ends - v.settings.daySeconds * 1000} until={ends} size={ring} label="Time left to talk" lowMs={60_000}>
        <span className="ring-time mono" style={{ fontSize: ring * 0.25 }}>{digits(left)}</span>
      </CountdownRing>
      <div className="now-text">
        <span className="eyebrow"><IconSun size={14} /> Discussion</span>
        <h3>{ready} of {humans.length} ready to vote</h3>
        {!compact && !mine && <p>You are watching this round.</p>}
        {mine && !compact && <div className="now-actions" title={meReady ? "You are ready. The vote opens when everyone is, or when time is up." : "Talk it over. The vote opens when everyone is ready, or when time is up."}><CommandButton id="day.ready" args={{ ready: !meReady }} variant={meReady ? "quiet" : "primary"} icon={<IconHand size={16} />}>{meReady ? "Not ready yet" : "I am ready to vote"}</CommandButton></div>}
      </div>
    </div>
  );
}

function VoteNow({ size, compact }: { size: number; compact: boolean }) {
  const { view } = useApp();
  const now = useNow(250);
  const v = view!, game = v.game!, mine = game.mine;
  const humans = v.players.filter(p => !p.bot);
  const voted = humans.filter(p => game.voted[p.seat]).length;
  const ring = compact ? Math.max(44, Math.min(size - 6, 64)) : Math.max(56, Math.min(size - 8, 116));
  const ends = game.voteEndsAt ?? now;
  const left = Math.max(0, ends - now);
  return (
    <div className={`now now-vote${compact ? " is-compact" : ""}${left < 6000 ? " is-urgent" : ""}`}>
      <CountdownRing from={ends - (v.settings.voteSeconds ?? 20) * 1000} until={ends} size={ring} label="Time left to vote">
        <span className="ring-time mono" style={{ fontSize: ring * 0.25 }}>{digits(Math.ceil(left / 1000))}</span>
      </CountdownRing>
      <div className="now-text">
        <span className="eyebrow"><IconVote size={14} /> The vote</span>
        <h3>{voted} of {humans.length} {humans.length === 1 ? "has" : "have"} voted</h3>
        {!compact && <p>{!mine ? "You are watching this round." : mine.vote === null ? "Click a player to vote. Anyone who has not voted when time runs out votes at random." : `You vote for ${v.players[mine.vote]?.name}. Click someone else to change it.`}</p>}
      </div>
    </div>
  );
}

/**
 * The verdict in the middle of the table: whether YOU won (the loudest thing in it), who won, and why. Its headline is
 * sized to the room it is given (`width`), so it never runs into the seats around it.
 */
export function Verdict({ compact = false, width, boxRef }: { compact?: boolean; width?: number; boxRef?: Ref<HTMLDivElement> }) {
  const { view } = useApp();
  const v = view!, final = v.game!.final!, mine = v.game!.mine;
  const o = final.outcome;
  const won = mine ? o.winners.includes(mine.seat) : null;
  const team = (o.pyreWon ?? o.burned) && o.winningTeam === "nobody" ? "pyre" : o.winningTeam;
  const title = verdictTitle(o);
  const size = width ? Math.round(Math.max(19, Math.min(36, width * (title.length > 30 ? 0.07 : 0.085)))) : undefined;
  return (
    <div ref={boxRef} className={`now now-verdict verdict-${team}${team === "nobody" ? "" : ` team-${team}`}${compact ? " is-compact" : ""}`} style={size ? { ["--vt" as string]: `${size}px`, maxWidth: width } : undefined}>
      {won !== null && <span className={`verdict-you ${won ? "is-won" : "is-lost"}`}>{won ? "You won" : "You lost"}</span>}
      <h3>{title}</h3>
      <p className="verdict-count"><b>{countLine(o, final.rules)}</b>{o.deaths.length ? ` · eliminated: ${o.deaths.map(i => v.players.find(p => p.seat === i)?.name ?? `seat ${i}`).join(", ")}` : ""}</p>
      <PlayAgain host={v.context.host} compact />
      {!compact && <p>{o.headline}</p>}
      {!compact && o.notes.map((n, i) => <p key={i} className="verdict-note">{n}</p>)}
    </div>
  );
}

/**
 * The Play again action, loud: the host's high-contrast primary button (and Leave beside it, quiet); everyone else
 * is told the host starts the next round.
 */
export function PlayAgain({ host, compact = false }: { host: boolean; compact?: boolean }) {
  return (
    <div className={`play-again${compact ? " is-compact" : ""}`}>
      {host ? <CommandButton id="game.playAgain" variant="primary" className="btn-play-again" /> : <p className="play-again-wait">Waiting for the host to start the next round.</p>}
      {!compact && <CommandButton id="room.leave" variant="quiet" />}
    </div>
  );
}

/** The headline of a result: the main team, and the Pyre's burning. */
export const verdictTitle = (o: { winningTeam: string; burned: boolean; pyreWon?: boolean }) =>
  o.burned ? (o.winningTeam === "centaur" ? "The Centaurs win, and the Phoenix burns" : o.winningTeam === "werewolf" ? "The Werewolves win, and the Phoenix burns" : "The Phoenix burns: the Pyre wins")
  : o.pyreWon ? "The Kindlers survive: the Pyre wins"
  : o.winningTeam === "nobody" ? "Nobody wins" : o.winningTeam === "werewolf" ? "The Werewolves win" : o.winningTeam === "centaur" ? "The Centaurs win" : `The ${teamShort(o.winningTeam as never)} wins`;

function LobbyCentre({ w, h }: { w: number; h: number }) {
  const { view, ctx } = useApp();
  const v = view!;
  const need = v.players.length + v.settings.centerCount;
  const problem = deckProblem(v.settings.deck, v.players.length, v.settings.centerCount, v.settings.rules, v.settings.mustDeal);
  const fan = useMemo(() => v.settings.deck.slice(0, 10), [v.settings.deck]);
  const small = h < 230 || w < 280;
  const c = Math.max(30, Math.min(84, h * (small ? 0.36 : 0.3), (w * 0.9) / Math.max(4, fan.length * 0.55)));
  const spread = Math.min(0.42, fan.length > 1 ? ((w * 0.86) / c - 1) / (fan.length - 1) : 0.42);
  return (
    <div className={`lobby-centre${small ? " is-compact" : ""}`}>
      <div className="lobby-fan" style={{ ["--csz" as string]: `${c}px`, ["--n" as string]: fan.length, ["--spread" as string]: spread }} aria-label={`The deck: ${v.settings.deck.map(roleName).join(", ")}`}>
        {fan.map((r, i) => <RoleIcon key={`${r}${i}`} role={r} style={{ ["--i" as string]: i - (fan.length - 1) / 2 }} />)}
        {!fan.length && <CardBack style={{ ["--i" as string]: 0 }} />}
      </div>
      <div className="lobby-status">
        <span className="eyebrow">Deck {v.settings.deck.length} of {need}</span>
        <h3>{problem ? (v.players.length < 3 ? "Waiting for players" : "Building the deck") : ctx.host ? "Ready to deal" : "Waiting for the host"}</h3>
        {!small && <p>{problem ?? `${v.players.length} players and ${v.settings.centerCount} cards in the centre.`}</p>}
      </div>
      {ctx.host && !small && <CommandButton id="game.start" variant="primary">Deal the cards</CommandButton>}
    </div>
  );
}
