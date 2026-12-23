/**
 * Suspicion tokens (shared/suspicions.ts): a player's private guesses, put on players' seats and centre cards. A token
 * is a round piece (`TokenDisc`) of one size wherever it is: on its pile in the bar (RolesInPlay.tsx), under a player
 * or on a centre card (`TokenTray`), and in the hand (tokenDrag.ts carries it from any of these to any other).
 *
 * Without dragging: the tag in a seat's name row or on a centre card's corner (`TokenTag`), any token lying there, or a
 * click anywhere on a centre card opens `TokenMenu`: the deck's roles and teams, each a toggle. Both ways change the
 * same board (src/app/tokenBoard.ts) with the registry's `notes.token` command, as do the palette and assistants.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { COMMAND } from "../../shared/commands";
import { TOKENS_PER_SEAT, tokenChoices, tokenKey, tokenName, tokenRole, tokenTeam, tokenTeamOf } from "../../shared/suspicions";
import type { RoleId, Slot } from "../../shared/roles";
import { useApp, type View } from "../app/store";
import { teamShort } from "../app/teams";
import { useTokenBoard } from "../app/tokenBoard";
import { RoleIcon } from "../cards/RoleIcon";
import { IconBookmark, IconX } from "./icons";
import { pressToken } from "./tokenDrag";

/** The size of a token at a table this wide, in px: the bar and the board measure the same width, so it is one size on both. */
export const tokenSize = (width: number) => (width < 640 ? 30 : 38);
export const tokenSizeVar = (width: number) => ({ ["--tok" as string]: `${tokenSize(width)}px`, ["--tok-n" as string]: tokenSize(width) }) as CSSProperties;

const discClass = (token: string) => `token-disc team-${tokenTeamOf(token) ?? "loner"}${tokenTeam(token) ? " is-team" : ""}`;
/** Outside a control, a team's letter is a tab stop, so the keyboard reaches its preview (as a RoleIcon is). */
const reach = (el: HTMLElement | null) => { if (el && !el.closest("button")) el.tabIndex = 0; };
/** What is on a token: the role's picture (with the role's preview), or the team's letter (with the team's: TeamPreview.tsx). */
export function TokenFace({ token, label }: { token: string; label?: string }) {
  const role = tokenRole(token), team = tokenTeam(token);
  if (role) return <RoleIcon role={role} label={label} />;
  return <span ref={reach} className="token-letter" data-team-token={team ?? undefined} role="img" aria-label={label ?? tokenName(token)} data-letter={team ? teamShort(team)[0] : "?"} />;
}
/** One token, lying still: a picture of it in a list. */
export const TokenChip = ({ token }: { token: string }) => <span className={`${discClass(token)} token-chip`}><TokenFace token={token} /></span>;

/** The token on its pile in the bar: pressed and moved, a token comes off the pile. */
export function PileToken({ token, depth, carry, label }: { token: string; /** How many more lie beneath it, as far as they show. */ depth: number; carry: boolean; label: string }) {
  const { move } = useTokenBoard();
  return (
    <span className={`${discClass(token)}${carry ? " is-loose" : ""}`} data-token={token} data-depth={depth} onPointerDown={carry ? e => pressToken(e, token, null, move) : undefined}>
      <TokenFace token={token} label={label} />
    </span>
  );
}

/**
 * The tokens lying on one seat or centre card, `width` wide: side by side, or overlapping as a stack when they would
 * not fit. Each can be carried off; a click on one opens the menu (`onOpen`), or is left to what it lies on.
 */
export function TokenTray({ at, tokens, name, width, size, onOpen }: { at: Slot; tokens: string[]; name: string; width: number; size: number; onOpen?: () => void }) {
  const { move } = useTokenBoard();
  const step = tokens.length > 1 ? Math.max(size * 0.34, Math.min(size + 5, (width - size) / (tokens.length - 1))) : 0;
  return (
    <span className="token-tray" style={{ ["--lap" as string]: `${Math.round(step - size)}px` }}>
      {tokens.map(t => {
        const cls = `${discClass(t)} is-loose`, press = (e: PointerEvent<HTMLElement>) => pressToken(e, t, at, move);
        const label = `Your token on ${name}: ${tokenName(t)}`;
        // On a seat or card that is itself a button (a vote, a night target) the token is part of that button.
        return onOpen
          ? <button key={t} type="button" className={cls} data-token={t} data-token-place onPointerDown={press} aria-label={`${label}. Change the tokens here`} onClick={e => { e.stopPropagation(); onOpen(); }}><TokenFace token={t} label={label} /></button>
          : <span key={t} className={cls} data-token={t} onPointerDown={press}><TokenFace token={t} label={label} /></span>;
      })}
    </span>
  );
}

/** The button that opens a place's menu. */
export function TokenTag({ name, onOpen }: { name: string; onOpen(): void }) {
  return (
    <button type="button" className="token-tag" aria-label={`Choose tokens for ${name}`} title={COMMAND["notes.token"].tooltip} data-command="notes.token" data-token-place onClick={e => { e.stopPropagation(); onOpen(); }}>
      <IconBookmark size={14} />
    </button>
  );
}

/** The menu of tokens for one seat or centre card: toggles, at most TOKENS_PER_SEAT, and a way to clear them. */
export function TokenMenu({ v, at, pos, onClose }: { v: View; at: Slot; pos: { x: number; y: number; up: boolean }; onClose(): void }) {
  const { exec } = useApp();
  const box = useRef<HTMLDivElement>(null);
  const { tokens, set } = useTokenBoard();
  const on = tokens[tokenKey(at)] ?? [];
  const choices = tokenChoices(v.settings.deck as RoleId[]);
  const roles = choices.filter(t => tokenRole(t)), teams = choices.filter(t => tokenTeam(t));
  const player = at.k === "p" ? v.players.find(p => p.seat === at.i) : null;
  const name = at.k === "c" ? `Centre ${at.i + 1}` : player?.me ? "yourself" : player?.name ?? `seat ${at.i}`;
  const place = at.k === "c" ? { center: at.i } : { seat: at.i };
  // Kept inside the table: placed beside the seat, then nudged in if the table is too short for it on that side.
  const [nudge, setNudge] = useState(0);
  useLayoutEffect(() => {
    const el = box.current, table = el?.offsetParent as HTMLElement | null;
    if (!el || !table) return;
    const h = el.offsetHeight, top = pos.up ? pos.y - h : pos.y;
    setNudge(Math.max(4 - top, 0) - Math.max(top + h - (table.clientHeight - 4), 0));
  }, [pos.x, pos.y, pos.up, on.length > 0]); // the clear button makes it taller
  useEffect(() => {
    const away = (e: globalThis.PointerEvent) => { 
      // A press on a place's own token button is left to its click, which switches the menu there or closes it.
      const t = e.target as Element;
      if (!box.current?.contains(t) && !t.closest?.("[data-token-place]")) onClose();
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    addEventListener("pointerdown", away); addEventListener("keydown", esc, true);
    box.current?.querySelector<HTMLButtonElement>("button.token-option")?.focus();
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", esc, true); };
  }, [onClose]);
  const toggle = (token: string) => set(at, token, !on.includes(token));
  const option = (t: string) => (
    <button key={t} type="button" className={`token-option${on.includes(t) ? " is-on" : ""}`} aria-pressed={on.includes(t)} onClick={() => toggle(t)}>
      <TokenChip token={t} /><span>{tokenName(t)}</span>
    </button>
  );
  return (
    <div ref={box} className={`token-menu${pos.up ? " is-up" : ""}`} style={{ left: pos.x, top: pos.y + nudge }} role="dialog" aria-label={`Your tokens on ${name}`}>
      <div className="token-menu-head">
        <strong>Your tokens on {name}</strong>
        <button type="button" className="token-close" aria-label="Close" onClick={onClose}><IconX size={14} /></button>
      </div>
      <p className="token-menu-note">Only you ever see these. Up to {TOKENS_PER_SEAT} per {at.k === "c" ? "card" : "player"}. You can also drag them from the bar below.</p>
      <div className="token-options">{roles.map(option)}</div>
      {teams.length > 0 && <div className="token-options is-teams">{teams.map(option)}</div>}
      {on.length > 0 && <button type="button" className="btn btn-plain token-clear" onClick={() => void exec("notes.clearTokens", place).catch(() => {})}>Clear tokens on {name}</button>}
    </div>
  );
}
