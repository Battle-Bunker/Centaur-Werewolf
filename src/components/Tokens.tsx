/**
 * Suspicion tokens (shared/suspicions.ts): a player's private guesses, put on players' seats and centre cards. On the
 * table they sit in the seat's name row, or on the centre card's top corner (`SeatTokens`), dashed, so they never pass for something the game told you. Clicking them,
 * or the empty tag in their place (or anywhere on a centre card), opens `TokenMenu`: the deck's roles and teams, each a toggle. Every change is the
 * registry's `notes.token` command, so the palette and connected assistants place the same tokens.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { COMMAND } from "../../shared/commands";
import { TOKENS_PER_SEAT, tokenChoices, tokenKey, tokenName, tokenRole, tokenTeam, tokenTeamOf } from "../../shared/suspicions";
import type { RoleId, Slot } from "../../shared/roles";
import { useApp, type View } from "../app/store";
import { RoleIcon } from "../cards/RoleIcon";
import { IconBookmark, IconX } from "./icons";

/** The viewer's own tokens, by place (`tokenKey`). Empty when they hold no seat in the game in view. */
export function myTokens(v: View): Record<string, string[]> {
  return (v.game?.mine?.suspicions as Record<string, string[]> | undefined) ?? {};
}
/** Whether the viewer can place tokens now (seated, during the night, the discussion or the vote). */
export const canToken = (v: View) => !!v.game?.mine && (v.phase === "night" || v.phase === "day" || v.phase === "vote");

/** One token as a small chip: the role's picture, or a dot in the team's colour (its name says which team). */
export function TokenChip({ token }: { token: string }) {
  const role = tokenRole(token), team = tokenTeam(token), colour = tokenTeamOf(token);
  const cls = `token-chip${colour ? ` team-${colour}` : ""}${team ? " is-team" : ""}`;
  // A role token's picture has the role's preview as its tooltip; a team token keeps a plain one.
  return role
    ? <span className={cls}><RoleIcon role={role} label={`Your token: ${tokenName(token)}`} /></span>
    : <span className={cls} title={`Your token: ${tokenName(token)}`}><span className="token-dot" aria-hidden /></span>;
}

/** The tokens on one seat or centre card, and (when tokens can be placed) the button that opens the menu. */
export function SeatTokens({ tokens, name, onOpen }: { tokens: string[]; name: string; onOpen?: () => void }) {
  if (!tokens.length && !onOpen) return null;
  const label = tokens.length ? `Your tokens on ${name}: ${tokens.map(tokenName).join(", ")}. Change them` : `Put a token on ${name}`;
  const chips = tokens.map(t => <TokenChip key={t} token={t} />);
  if (!onOpen) return <span className="seat-tokens" aria-label={label}>{chips}</span>;
  return (
    <button type="button" className={`seat-tokens is-button${tokens.length ? "" : " is-empty"}`} aria-label={label} data-command="notes.token" data-token-place
      onClick={e => { e.stopPropagation(); onOpen(); }}>
      {chips.length ? chips : <span className="token-add" title={COMMAND["notes.token"].tooltip}><IconBookmark size={14} /></span>}
    </button>
  );
}

/** The menu of tokens for one seat or centre card: toggles, at most TOKENS_PER_SEAT, and a way to clear them. */
export function TokenMenu({ v, at, pos, onClose }: { v: View; at: Slot; pos: { x: number; y: number; up: boolean }; onClose(): void }) {
  const { exec } = useApp();
  const box = useRef<HTMLDivElement>(null);
  const on = myTokens(v)[tokenKey(at)] ?? [];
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
    const away = (e: PointerEvent) => { 
      // A press on a place's own token button is left to its click, which switches the menu there or closes it.
      const t = e.target as Element;
      if (!box.current?.contains(t) && !t.closest?.("[data-token-place]")) onClose();
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    addEventListener("pointerdown", away); addEventListener("keydown", esc, true);
    box.current?.querySelector<HTMLButtonElement>("button.token-option")?.focus();
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", esc, true); };
  }, [onClose]);
  const toggle = (token: string) => void exec("notes.token", { ...place, token, on: !on.includes(token) }).catch(() => {});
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
      <p className="token-menu-note">Only you ever see these. Up to {TOKENS_PER_SEAT} per {at.k === "c" ? "card" : "player"}.</p>
      <div className="token-options">{roles.map(option)}</div>
      {teams.length > 0 && <div className="token-options is-teams">{teams.map(option)}</div>}
      {on.length > 0 && <button type="button" className="btn btn-plain token-clear" onClick={() => void exec("notes.clearTokens", place).catch(() => {})}>Clear tokens on {name}</button>}
    </div>
  );
}
