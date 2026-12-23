/**
 * The table: every player on a ring in seat order, you at the bottom, the centre cards in the middle with the night's
 * current turn staged above them. It takes most of the screen on purpose. Each seat's `.seat-media` box is a 4:3
 * tile that holds the player's live camera (`SeatVideo`) over their avatar; hovering a seat, or its player speaking,
 * enlarges it. The call's controls (`MediaBar`) sit over the table's corner (in a row of their own on a phone).
 *
 * At the end of the game the seats become result tiles (`ResultSeat`): the final character and team, WON or LOST. A
 * table too narrow for a ring of them (a phone) shows the same tiles as a grid (`ResultBoard`).
 *
 * Seats and centre cards become buttons when something is being chosen (a night target, a vote): the side panel or
 * the day phase publishes a `picker`, and the table only shows it.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ROLE, roleName, sameSlot, slotKey, type RoleId, type Slot } from "../../shared/roles";
import { markersFor, type Marker } from "../app/knowledge";
import { layoutTable, type TableLayout } from "../app/layout";
import { useApp, type Picker, type View } from "../app/store";
import { Avatar, Card } from "./bits";
import { CentreStage, Verdict } from "./CentreStage";
import { IconBot, IconCheck, IconCrown, IconHand, IconMicOff, IconSpark, IconWifiOff } from "./icons";
import { myNight } from "../app/night";
import { RESULT_ASPECT, ResultBoard, ResultSeat } from "./ResultSeat";
import { Presence, usePresence } from "./Setup";
import { Pin } from "./Pin";
import { RoleIcon } from "../cards/RoleIcon";
import { SeatVideo, useMicMuted } from "./SeatVideo";
import { useMedia } from "../app/media";
import { canToken, useTokenBoard } from "../app/tokenBoard";
import { TokenMenu, tokenSize, tokenSizeVar, TokenTag, TokenTray } from "./Tokens";
import { tokenKey, tokenName } from "../../shared/suspicions";

export function Table() {
  const { view, picker, exec } = useApp();
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const v = view!;
  const game = v.game, mine = game?.mine ?? null, final = game?.final ?? null;
  const n = v.players.length;
  const viewer = mine?.seat ?? Math.max(0, v.players.findIndex(p => p.me));
  const ended = !!final;
  // The end: a result tile is one box (no name beneath, no card on its corner), and the verdict needs a roomier middle.
  // The viewer's suspicion tokens lie beneath a player, at the end of the name's row, which is taller while they can be placed.
  const tokening = canToken(v), tok = tokenSize(size.w), nameH = tokening ? tok - 2 : size.w < 560 ? 22 : 28;
  const L = useMemo(() => (!size.w ? null : ended
    ? layoutTable(size.w, size.h, Math.max(1, n), viewer, { nameH: 0, aspect: RESULT_ASPECT, over: 0.05, maxTw: 300, minCentre: [Math.min(370, size.w * 0.36), Math.min(280, size.h * 0.36)] })
    : layoutTable(size.w, size.h, Math.max(1, n), viewer, { nameH })), [size.w, size.h, n, viewer, ended, nameH]);
  // Below this width a result tile cannot hold a card beside the words: the seats are laid out as a grid instead.
  const board = ended && !!L && L.tw < RING_MIN_TILE;

  const markers = useMemo(() => markersFor(v, mine?.journal ?? [], mine?.seat ?? -1), [v, mine?.journal, mine?.seat]);

  // During the vote the table itself is the ballot.
  const ballot: Picker | null = v.phase === "vote" && mine ? {
    legal: v.players.filter(p => p.seat !== mine.seat).map(p => ({ k: "p" as const, i: p.seat })),
    chosen: mine.vote !== null ? [{ k: "p", i: mine.vote }] : [],
    hint: "",
    done: mine.vote !== null,
    onPick: s => { if (s.i !== mine.vote) void exec("day.vote", { seat: s.i }).catch(() => {}); },
  } : null;
  const pick = v.phase === "night" ? picker : ballot;
  const legal = (s: Slot) => !!pick?.legal.some(l => sameSlot(l, s));
  const order = (s: Slot) => pick ? pick.chosen.findIndex(l => sameSlot(l, s)) : -1;

  const bubbles = useBubbles(v);
  // Suspicion tokens: the viewer's own, and the seat or centre card whose token menu is open.
  const { tokens } = useTokenBoard();
  const [tokenAt, setTokenAt] = useState<Slot | null>(null);
  const toggleTokens = (s: Slot) => setTokenAt(t => (t && sameSlot(t, s) ? null : s));
  useEffect(() => { if (!tokening) setTokenAt(null); }, [tokening]);
  // The night's planning has begun: say so, even if the panel is hidden or showing the chat.
  const { toast, setTab } = useApp();
  const planning = !!myNight(v)?.planning && !!myNight(v)?.open;
  const awake = planning && !v.game?.mine?.planReady;
  const wasPlanning = useRef(false);
  useEffect(() => {
    if (planning && !wasPlanning.current) { toast("Night: write the rules for your night action. It all plays at once when planning ends.", "ok"); setTab("mine"); }
    wasPlanning.current = planning;
  }, [planning]); // eslint-disable-line react-hooks/exhaustive-deps

  // While the phase curtain is up (the phase changed with this page open), the deal and the reveal wait for it.
  const changed = useRef<{ key: string; at: number; live: boolean } | null>(null);
  const phaseKey = `${v.round}:${v.phase}`;
  if (changed.current?.key !== phaseKey) changed.current = { key: phaseKey, at: Date.now(), live: !!changed.current };
  const lead = changed.current.live ? 1500 : 0;
  const fresh = v.phase === "night" && !!game && (changed.current.live ? Date.now() - changed.current.at < 6000 : Date.now() - game.planStartsAt < 2500);

  const arrows = useMemo(() => {
    if (!L) return [];
    if (final) return final.votes.flatMap((t, i) => (t === null ? [] : [{ from: i, to: t, mine: i === mine?.seat, forced: final.forcedVotes.includes(i) }]));
    if (v.phase === "vote" && mine && mine.vote !== null) return [{ from: mine.seat, to: mine.vote, mine: true, forced: false }];
    return [];
  }, [L, final, v.phase, mine]);

  return (
    <div className={`table${awake ? " is-awake" : ""}${pick ? (pick.done ? " is-settled" : " is-picking") : ""}${ended ? " is-ended" : ""}${board ? " is-board" : ""}`} ref={box} aria-label="The table" style={{ ["--lead" as string]: `${lead}ms`, ...tokenSizeVar(size.w) }}>
      {L && board && final && <ResultBoard v={v} final={final} verdict={<Verdict />} bubbles={bubbles} lead={lead} />}
      {L && !board && (
        <>
          <div className="felt" style={{ left: L.cx, top: L.cy, width: Math.max(160, (size.w - L.tw * 0.9)), height: Math.max(120, (size.h - L.th * 0.9)) }} aria-hidden />
          <div className="centre" style={{ left: L.cx - L.cw / 2, top: L.cy - L.ch / 2, width: L.cw, height: L.ch }}>
            <CentreStage w={L.cw} h={L.ch} pick={pick} legal={legal} order={order} markers={markers} fresh={fresh} lead={lead} tokens={tokens} tokening={tokening} tok={tok} onTokens={tokening ? toggleTokens : undefined} />
          </div>
          {arrows.length > 0 && <VoteArrows L={L} arrows={arrows} reveal={!!final} />}
          {v.players.map((p, idx) => {
            const s: Slot = { k: "p", i: p.seat };
            const pos = L.seats[p.seat] ?? L.seats[idx];
            const dealIndex = ((p.seat - viewer) % n + n) % n;
            if (final) return <ResultSeat key={p.id} v={v} final={final} p={p} tw={L.tw} style={{ left: pos.x, top: pos.y }} top={pos.y < L.cy - 4} bubble={bubbles[p.seat]} flip={lead > 0} wait={lead + 400 + dealIndex * 260} />;
            return (
              <Seat key={p.id} v={v} p={p} pos={pos} L={L} legal={legal(s)} order={order(s)} onPick={() => pick?.onPick(s)} marks={markers[slotKey(s)] ?? []}
                bubble={bubbles[p.seat]} awake={awake && p.me} fresh={fresh} lead={lead} dealIndex={dealIndex} ordered={!!pick?.ordered}
                tokens={tokens[tokenKey(s)] ?? []} tokening={tokening} tok={tok} onTokens={tokening && !legal(s) ? () => toggleTokens(s) : undefined} />
            );
          })}
          {tokenAt && tokening && (() => {
            const pos = tokenAt.k === "p" ? seatMenuPos(L, tokenAt.i, size.w) : centreMenuPos(box.current, tokenAt.i);
            return pos && <TokenMenu key={tokenKey(tokenAt)} v={v} at={tokenAt} pos={pos} onClose={() => setTokenAt(null)} />;
          })()}
        </>
      )}
    </div>
  );
}

/** Where the token menu opens: its middle, and the edge it grows from (`up`: its bottom edge). */
type MenuPos = { x: number; y: number; up: boolean };
const MENU_HALF = 150;
const menuX = (x: number, w: number) => Math.min(Math.max(x, MENU_HALF), Math.max(MENU_HALF, w - MENU_HALF));
function seatMenuPos(L: TableLayout, seat: number, w: number): MenuPos | null {
  const at = L.seats[seat];
  if (!at) return null;
  const up = at.y > L.cy;
  return { x: menuX(at.x, w), y: up ? at.y - L.th / 2 - 6 : at.y + L.th / 2 + L.nameH + 4, up };
}
/** Beside the row of centre cards, on the marked card's side, where there is room: all of them stay in view and in reach. Otherwise under or over the card. */
function centreMenuPos(table: HTMLElement | null, card: number): MenuPos | null {
  const face = table?.querySelectorAll(".centre-card-face")[card], row = face?.closest(".centre-cards");
  if (!table || !face || !row) return null;
  const t = table.getBoundingClientRect(), r = face.getBoundingClientRect(), gap = 14;
  const faces = [...row.querySelectorAll(".centre-card-face")].map(f => f.getBoundingClientRect());
  const left = Math.min(...faces.map(f => f.left)) - t.left, right = Math.max(...faces.map(f => f.right)) - t.left;
  const x = (r.left + r.right) / 2 - t.left, top = r.top - t.top, bottom = r.bottom - t.top;
  const sides = [{ at: right + gap + MENU_HALF, fits: right + gap + MENU_HALF * 2 <= t.width }, { at: left - gap - MENU_HALF, fits: left - gap - MENU_HALF * 2 >= 0 }];
  if (x < (left + right) / 2) sides.reverse();
  const side = sides.find(s => s.fits);
  if (side) return { x: side.at, y: top, up: false };
  const up = top > t.height - bottom;
  return { x: menuX(x, t.width), y: up ? top - gap : bottom + gap, up };
}

type Player = View["players"][number];
/** The narrowest result tile the ring shows; narrower, the result is a grid of tiles. */
const RING_MIN_TILE = 184;

function Seat({ v, p, pos, L, legal, order, onPick, marks, bubble, awake, fresh, lead, dealIndex, ordered, tokens, tokening, tok, onTokens }: {
  v: View; p: Player; pos: { x: number; y: number }; L: TableLayout; legal: boolean; order: number; onPick(): void; marks: Marker[];
  bubble?: { id: string; text: string }; awake: boolean; fresh: boolean; lead: number; dealIndex: number; ordered: boolean;
  /** The viewer's private suspicion tokens on this seat, whether they can be moved now, their size, and how to open the menu (absent: a click here does something else). */
  tokens: string[]; tokening: boolean; tok: number; onTokens?: () => void;
}) {
  const game = v.game, mine = game?.mine ?? null;
  const role: RoleId | null = game && mine?.seat === p.seat ? mine.dealt : null;
  const voted = v.phase === "vote" && !!game?.voted[p.seat];
  const ready = v.phase === "day" && !!game?.ready?.[p.seat];
  const myVote = v.phase === "vote" && mine?.vote === p.seat;
  const presence = usePresence(p);
  // Speaking in the call: what the call last said. Not on a seat that shows as offline.
  const talking = useMedia().state.speaking.has(p.id) && !!v.media.policy.subscribe && presence !== "offline";
  const offline = presence === "offline";
  const micMuted = useMicMuted(p, offline);
  // A play-test table's host sees the deal.
  const dealtHere = game?.playtestDeal && !(mine?.seat === p.seat) ? game.playtestDeal.dealt[p.seat] : null;
  const chosen = order >= 0;
  const cls = ["seat", p.me && "is-me", legal && "is-legal", chosen && "is-chosen", bubble && "is-speaking", talking && "is-talking", awake && "is-awake", offline && "is-offline", ready && "is-ready", pos.y < L.cy - 4 && "is-top", L.tw < 120 && "is-small"].filter(Boolean).join(" ");
  const cardSize = Math.round(L.tw * 0.3);
  const style = { left: pos.x, top: pos.y, width: L.tw, ["--tw" as string]: `${L.tw}px`, ["--th" as string]: `${L.th}px`, ["--csz" as string]: `${cardSize}px`, ["--name-h" as string]: `${L.nameH}px`,
    ["--from-x" as string]: `${L.cx - pos.x}px`, ["--from-y" as string]: `${L.cy - pos.y}px`, ["--deal" as string]: `${dealIndex * 110}ms` } as CSSProperties;
  const label = `${p.name}${p.me ? " (you)" : ""}${p.bot ? ", practice bot" : ""}${p.ai ? ", AI player" : ""}${offline ? ", offline" : ""}${micMuted ? ", microphone muted" : ""}${ready ? ", ready to vote" : ""}${voted ? ", has voted" : ""}${tokens.length ? `, your tokens: ${tokens.map(tokenName).join(", ")}` : ""}${myVote ? ", your vote" : ""}${marks.length ? `. ${marks.map(m => m.title).join(" ")}` : ""}`;
  const body = (
    <>
      <span className="seat-media">
        <Avatar name={p.name} bot={p.bot} image={p.image} />
        {/* A bot seat shows a picture only when a camera bot sits in it (play-test tables, e2e/video-bots.cjs). */}
        {!p.ai && <SeatVideo p={p} />}
        {game && (
          <span className={`seat-card${fresh ? " is-dealt" : ""}`}>
            <Card role={role} label={role ? `You were dealt the ${ROLE[role].name}; your card may have been moved since` : undefined} size={cardSize} reveal={fresh} flipDelay={fresh ? lead + 900 + dealIndex * 110 : 0} />
          </span>
        )}
        {!!marks.length && (
          <span className="pins">
            {marks.slice(-3).map((m, k) => <Pin key={k} m={m} />)}
            {marks.length > 3 && <span className="pin pin-more" title={marks.slice(0, -3).map(m => m.title).join(" ")}>+{marks.length - 3}</span>}
          </span>
        )}
        {offline && <span className="seat-offline" title="No word from this player for a while: their connection may have dropped."><IconWifiOff size={16} /><span>Offline</span></span>}
        {micMuted && <span className="seat-muted" title={p.me ? "Your microphone is muted" : `${p.name} has muted their microphone`}><IconMicOff size={13} strokeWidth={2.4} /></span>}
        {voted && <span className="seat-voted" title="Has voted (not for whom)"><IconCheck size={12} strokeWidth={2.6} /> voted</span>}
        {ready && <span className="seat-voted seat-ready"><IconHand size={12} strokeWidth={2.2} /> ready</span>}
        {dealtHere && <span className="seat-dealt"><RoleIcon role={dealtHere} label={`Play-test: dealt ${roleName(dealtHere)}`} />{roleName(dealtHere)}</span>}
        {myVote && <span className="seat-myvote">Your vote</span>}
        {chosen && <span className="pick-badge">{ordered ? order + 1 : <IconCheck size={14} strokeWidth={3} />}</span>}
        {bubble && <span key={bubble.id} className={`caption${marks.length ? " is-up" : ""}`} role="presentation">{bubble.text.length > 120 ? `${bubble.text.slice(0, 118)}…` : bubble.text}</span>}
      </span>
      <span className="seat-bar">
        {p.host && <IconCrown size={13} className="seat-host" aria-label="host" />}
        <span className="seat-name" title={p.name}>{p.name}</span>
        {p.me && <span className="seat-you">you</span>}
        {p.ai && <span className="seat-ai" title="AI player"><IconSpark size={12} /> AI</span>}
        {tokening && tokens.length > 0
          ? <TokenTray at={{ k: "p", i: p.seat }} tokens={tokens} name={p.name} width={Math.min(L.tw * 0.62, L.tw - 26)} size={tok} onOpen={onTokens} />
          : onTokens && <TokenTag name={p.name} onOpen={onTokens} />}
        {p.bot ? <IconBot size={13} className="seat-bot" aria-label="bot" /> : !p.me && <Presence p={p} compact />}
      </span>
    </>
  );
  const drop = tokening ? tokenKey({ k: "p", i: p.seat }) : undefined;
  return legal
    ? <button type="button" className={cls} style={style} data-token-drop={drop} onClick={onPick} aria-pressed={chosen} aria-label={`${chosen ? "Chosen: " : "Choose "}${label}`}>{body}</button>
    : <div className={cls} style={style} data-token-drop={drop} role="group" aria-label={label}>{body}</div>;
}

/** Short speech bubbles by a seat when that player posts in the chat. */
function useBubbles(v: View) {
  const seen = useRef<Set<string> | null>(null);
  const [bubbles, setBubbles] = useState<Record<number, { id: string; text: string }>>({});
  useEffect(() => {
    if (!seen.current) { seen.current = new Set(v.messages.map(m => m.id)); return; }
    for (const m of v.messages) {
      if (seen.current.has(m.id)) continue;
      seen.current.add(m.id);
      // A sealed message is signed by a role, not a player: no bubble on anyone's seat.
      if (m.seat === null || m.seat === undefined || m.seal) continue;
      const seat = m.seat;
      setBubbles(b => ({ ...b, [seat]: { id: m.id, text: m.text } }));
      setTimeout(() => setBubbles(b => (b[seat]?.id === m.id ? Object.fromEntries(Object.entries(b).filter(([k]) => +k !== seat)) : b)), 6500);
    }
  }, [v.messages]);
  return bubbles;
}

/**
 * Who voted for whom, drawn across the table: your own vote during the day, everyone's at the end. An arrow leaves the
 * edge of the voter's tile and its head stops just short of the edge of the tile voted for; the ends that share a
 * tile are spread along its edge.
 */
function VoteArrows({ L, arrows, reveal }: { L: TableLayout; arrows: { from: number; to: number; mine: boolean; forced: boolean }[]; reveal: boolean }) {
  // A seat's box is centred on its position: the tile, then the name. At the end the result tile is the whole box.
  const under = L.nameH, gap = 5, head = Math.max(11, Math.min(16, 8 + L.tw * 0.03));
  const mid = (i: number) => ({ x: L.seats[i].x, y: L.seats[i].y - under / 2 });
  // Where a ray from a tile's middle leaves what the seat covers: the tile, the card on its corner, the text beneath.
  // (A result tile has no card on its corner.)
  const edge = (i: number, t: number) => {
    const P = mid(i), dx = Math.cos(t), dy = Math.sin(t);
    const r = (card: number) => Math.min((L.tw / 2 + gap + (dx > 0 ? card : 0)) / Math.abs(dx || 1e-6), (L.th / 2 + gap + (dy > 0 ? under : card)) / Math.abs(dy || 1e-6));
    const d = r(!reveal && dx > 0 && P.y + dy * r(0) < P.y + L.th * 0.1 ? L.tw * 0.08 : 0);
    return { x: P.x + dx * d, y: P.y + dy * d, dx, dy };
  };
  const bends = arrows.map(a => {
    const A = mid(a.from), B = mid(a.to);
    const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    // Bend toward the middle of the table, and to one side so A→B and B→A do not overlap.
    const dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
    return { x: mx + (L.cx - mx) * 0.28 + (-dy / len) * 26, y: my + (L.cy - my) * 0.28 + (dx / len) * 26 };
  });
  // Each end meets its tile on the side facing the bend. Ends at one tile closer together than an arrowhead are fanned apart.
  const ends = arrows.flatMap((a, k) => [a.from, a.to].map((seat, e) => {
    const P = mid(seat), inward = Math.atan2(L.cy - P.y, L.cx - P.x);
    const t = Math.atan2(bends[k].y - P.y, bends[k].x - P.x) - inward;
    return { k, e, seat, inward, t: Math.atan2(Math.sin(t), Math.cos(t)) };
  }));
  const sep = (head * 1.5) / (Math.min(L.tw, L.th) / 2);
  const at: ReturnType<typeof edge>[][] = arrows.map(() => []);
  for (const seat of new Set(ends.map(p => p.seat))) {
    const here = ends.filter(p => p.seat === seat).sort((p, q) => p.t - q.t);
    const was = here.reduce((s, p) => s + p.t, 0);
    for (let i = 1; i < here.length; i++) here[i].t = Math.max(here[i].t, here[i - 1].t + sep);
    const shift = (here.reduce((s, p) => s + p.t, 0) - was) / here.length;
    for (const p of here) at[p.k][p.e] = edge(seat, p.inward + p.t - shift);
  }
  // The lines run beneath the centre of the table; the heads, each beside the tile voted for, are drawn above it.
  const layer = (heads: boolean) => (
    <svg className={`arrows${heads ? " is-heads" : ""}${reveal ? " is-reveal" : ""}`} aria-hidden>
      {arrows.map((a, k) => {
        // A curve that leaves and arrives square to the tiles, so a head always points into the tile it is beside.
        const [S, T] = at[k], reach = Math.hypot(T.x - S.x, T.y - S.y) * 0.36;
        // The point of the head is the end of the arrow: its line stops inside the head.
        const back = (along: number, across: number) => `${T.x + T.dx * head * along + T.dy * head * across} ${T.y + T.dy * head * along - T.dx * head * across}`;
        const cls = `${a.mine ? " is-mine" : ""}${a.forced ? " is-forced" : ""}`, style = { ["--k" as string]: k };
        return heads
          ? <path key={k} className={`arrow-head${cls}`} style={style} d={`M${T.x} ${T.y}L${back(1, 0.44)} ${back(0.74, 0)} ${back(1, -0.44)}z`} />
          : <path key={k} className={`arrow${cls}`} style={style} d={`M${S.x} ${S.y} C${S.x + S.dx * reach} ${S.y + S.dy * reach} ${T.x + T.dx * reach} ${T.y + T.dy * reach} ${back(0.8, 0)}`} pathLength={1} />;
      })}
    </svg>
  );
  return <>{layer(false)}{layer(true)}</>;
}

