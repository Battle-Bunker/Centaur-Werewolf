/**
 * A seat at the end of the game: what the player ended as and whether they won, said loudly. A WON or LOST banner
 * across the top, the card of the FINAL character (a copier shows what it copied, with the copier's own card as a
 * small badge on its corner; a bitten player's card carries the Werewolf letter), the name, the final role and team in
 * words, and how that differs from the deal. The tile is tinted and bordered in the final team's colour. Everything
 * shown comes from the engine's result through `seatEnding` (src/app/ending.ts).
 *
 * On the ring it replaces the 4:3 picture tile (the player's picture shrinks to a small disc beside the name). Where
 * the table is too narrow for a ring of such tiles (a phone), `ResultBoard` lays the same tiles out as a grid.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { roleName } from "../../shared/roles";
import { endingReason, endingRole, endingSentence, endingWas, seatEnding, teamLabel } from "../app/ending";
import { useMedia } from "../app/media";
import type { View } from "../app/store";
import { RoleIcon, TeamLetter } from "../cards/RoleIcon";
import { Avatar, Card } from "./bits";
import { IconBot, IconCrown, IconSpark } from "./icons";
import { SeatVideo } from "./SeatVideo";

type Player = View["players"][number];
type Final = NonNullable<NonNullable<View["game"]>["final"]>;

/** The height of a result tile on the ring, for a tile `tw` wide. */
export const RESULT_ASPECT = 0.8;

export function ResultSeat({ v, final, p, tw, style, top, bubble, wait = 0, flip = false, showVote = false }: {
  v: View; final: Final; p: Player;
  /** The tile's width on the ring; absent on the board, where the grid sizes it. */
  tw?: number;
  style?: CSSProperties; top?: boolean; bubble?: { id: string; text: string };
  /** Milliseconds before this seat's card turns over (the reveal, when the game ended with this page open). */
  wait?: number; flip?: boolean;
  /** Name the seat voted for in words (the board has no arrows). */
  showVote?: boolean;
}) {
  const e = seatEnding(final, p.seat);
  const talking = useMedia().state.speaking.has(p.id) && !!v.media.policy.subscribe;
  const was = endingWas(e);
  const nameOf = (seat: number) => v.players.find(q => q.seat === seat)?.name ?? `seat ${seat}`;
  // Why the seat is on that side when its card does not say (a bond, an egg); a bite has its own tag.
  const reason = e.mark ? endingReason(e, nameOf) : null;
  // The card it was dealt, small, whenever the card that decided its game is another one.
  const origin = e.dealt !== e.role ? e.dealt : e.copier;
  // A tile on the ring has a fixed height. If its words do not fit (a long name, a long role and every tag at once),
  // they are set tighter, and nothing is cut off.
  const text = useRef<HTMLSpanElement>(null);
  const [tight, setTight] = useState(0);
  const words = `${p.name}|${e.role}|${was}|${reason}|${e.dead}|${e.bitten}|${e.randomVote}|${tw}`;
  useLayoutEffect(() => { setTight(0); }, [words]);
  useLayoutEffect(() => {
    const el = text.current;
    if (tw && el && tight < 2 && el.scrollHeight > el.clientHeight + 1) setTight(tight + 1);
  }, [words, tight, tw]);
  // The printed card needs 80 px of width (docs/design/avatars.md); below that, the square thumbnail.
  // The card takes the tile's height under the banner (these numbers mirror result.css: the band, the padding, the border).
  const th = tw ? tw * RESULT_ASPECT : 0;
  const room = tw ? th - Math.max(22, tw * 0.115) - tw * 0.072 - 6 : 0;
  const printed = !!tw && room / 1.4 >= 80;
  const cardW = !tw ? 54 : printed ? Math.floor(Math.min(room / 1.4, tw * 0.42)) : Math.floor(Math.min(room, tw * 0.4));
  const votedFor = e.vote === null ? null : nameOf(e.vote);
  const cls = ["seat", "rseat", `team-${e.team}`, e.won ? "is-won" : "is-lost", p.me && "is-me", e.dead && "is-dead", bubble && "is-speaking", talking && "is-talking", top && "is-top", !tw && "is-board", tight === 1 && "is-tight", tight === 2 && "is-tighter"].filter(Boolean).join(" ");
  const label = `${endingSentence(`${p.name}${p.me ? " (you)" : ""}`, e)} ${e.tally} vote${e.tally === 1 ? "" : "s"} against${votedFor ? `; ${e.randomVote ? "did not vote in time, voted at random for" : "voted for"} ${votedFor}` : ""}.`;
  const css = { ...style, ...(tw ? { width: tw, height: th, ["--tw" as string]: `${tw}px` } : {}), ["--cw" as string]: `${cardW}px`, ["--rvd" as string]: flip ? `${wait + 700}ms` : "0ms" } as CSSProperties;
  return (
    <div className={cls} style={css} role="group" aria-label={label} data-result={e.won ? "won" : "lost"} data-team={e.team} data-role={e.role}>
      <span className="rs-banner">
        <span className="rs-face"><Avatar name={p.name} bot={p.bot} image={p.image} size="sm" />{!p.bot && !p.ai && <SeatVideo p={p} />}</span>
        {p.me ? (e.won ? "You won" : "You lost") : e.won ? "Won" : "Lost"}
        {e.tally > 0 && <span className="rs-tally" title={`${e.tally} vote${e.tally === 1 ? "" : "s"} against`}>{e.tally} vote{e.tally === 1 ? "" : "s"}</span>}
      </span>
      <span className="rs-body">
        <span className="rs-card" title={`${e.why}${e.copier ? ` The ${roleName(e.copier)} card they hold is a copy of the ${roleName(e.role)}.` : ""}`}>
          <Card role={e.role} size={cardW} printed={printed} team={e.teamChanged ? e.team : undefined} reveal={flip} flipDelay={wait} label={`${endingRole(e)}, ${teamLabel(e.team)}`} />
          {!printed && e.teamChanged && <TeamLetter team={e.team} className="rs-letter" />}
          {origin && <span className="rs-via" title={e.copier === origin ? `Holds the ${roleName(origin)} card, which copied the ${roleName(e.role)}` : `Dealt the ${roleName(origin)}`}><RoleIcon role={origin} /></span>}
        </span>
        <span className="rs-text" ref={text}>
          <span className="rs-who">
            <span className="seat-name" title={p.name}>{p.name}</span>
            {p.host && <IconCrown size={12} className="seat-host" aria-label="host" />}
            {p.bot && <IconBot size={12} className="seat-bot" aria-label="bot" />}
            {p.ai && <span className="seat-ai" title="AI player"><IconSpark size={11} /> AI</span>}
          </span>
          <span className="rs-role">{endingRole(e)}</span>
          <span className="rs-team"><span className="team-pip" aria-hidden />{teamLabel(e.team)}</span>
          {reason && <span className="rs-reason">{reason}</span>}
          {was && <span className="rs-was">{was}</span>}
          <span className="rs-chips">
            {e.dead && <Chip kind="dead" title="Eliminated by the vote">Eliminated</Chip>}
            {e.bitten && <Chip kind="bitten" title="Bitten in the night: plays for the Werewolf team whatever card they hold">Bitten</Chip>}
            {e.randomVote && <Chip kind="random" title="Did not vote in time: the game voted at random for them.">Random vote</Chip>}
            {showVote && votedFor && <Chip kind="vote" title={`${e.randomVote ? "Voted at random for" : "Voted for"} ${votedFor}`}>voted <b>{votedFor}</b></Chip>}
          </span>
        </span>
      </span>
      {bubble && <span key={bubble.id} className="caption" role="presentation">{bubble.text.length > 120 ? `${bubble.text.slice(0, 118)}…` : bubble.text}</span>}
    </div>
  );
}

function Chip({ kind, title, children }: { kind: string; title: string; children: ReactNode }) {
  return <span className={`rs-chip rs-${kind}`} title={title}>{children}</span>;
}

/**
 * The result where a ring cannot carry it: the verdict, every seat as a tile in a grid (you first, then the other
 * winners, then the rest, each in seat order), and the centre cards. The votes are written on the tiles.
 */
export function ResultBoard({ v, final, verdict, bubbles, lead }: { v: View; final: Final; verdict: ReactNode; bubbles: Record<number, { id: string; text: string }>; lead: number }) {
  const won = (seat: number) => final.outcome.winners.includes(seat);
  const order = [...v.players].sort((a, b) => Number(b.me) - Number(a.me) || Number(won(b.seat)) - Number(won(a.seat)) || a.seat - b.seat);
  return (
    <div className="result-board">
      {verdict}
      <div className="rb-seats">
        {order.map((p, k) => <ResultSeat key={p.id} v={v} final={final} p={p} bubble={bubbles[p.seat]} flip={lead > 0} wait={lead + 400 + k * 200} showVote />)}
      </div>
      <div className="rb-centre">
        <span className="eyebrow">Left in the centre</span>
        <div>{final.center.map((r, i) => <span key={i} className="rb-centre-card"><RoleIcon role={r} /><span>{roleName(r)}</span></span>)}</div>
      </div>
    </div>
  );
}
