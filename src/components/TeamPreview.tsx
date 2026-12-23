/**
 * What a team's token says about its team: how it wins at this table (src/app/teamWins.ts), beside the token. It
 * behaves as a role icon's preview does (src/cards/rolePreview.tsx, which knows roles only): hover or keyboard focus
 * shows it, a tap or a click pins it until a press elsewhere or Escape. A team token inside a control previews on
 * hover and leaves the press to the control. One layer, mounted once with the bar.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { RoleId, Team } from "../../shared/roles";
import { teamToken, tokenName } from "../../shared/suspicions";
import type { View } from "../app/store";
import { teamWins } from "../app/teamWins";

const MARK = "[data-team-token]", ID = "team-preview", DELAY = 250, GAP = 10, MARGIN = 8;

export function TeamPreview({ v }: { v: View }) {
  const [open, setOpen] = useState<{ el: HTMLElement; team: Team; pinned: boolean } | null>(null);
  const now = useRef(open);
  now.current = open;
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined, closedBy: HTMLElement | null = null;
    const markAt = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>(MARK) ?? t.closest("button")?.querySelector<HTMLElement>(`:scope > ${MARK}, :scope > .token-chip > ${MARK}`) ?? null : null);
    const show = (el: HTMLElement, pinned: boolean) => { if (!document.documentElement.hasAttribute("data-carrying")) setOpen({ el, team: el.dataset.teamToken as Team, pinned }); };
    const close = () => { clearTimeout(timer); if (now.current) setOpen(null); };
    const handlers: [keyof DocumentEventMap, (e: Event) => void][] = [
      ["pointerover", e => {
        if ((e as PointerEvent).pointerType === "touch" || now.current?.pinned) return;
        const el = markAt(e.target);
        if (el && el === now.current?.el) return;
        close();
        if (el) timer = setTimeout(() => el.isConnected && show(el, false), DELAY);
      }],
      ["pointerdown", e => {
        if (e.target instanceof Node && box.current?.contains(e.target)) return;
        closedBy = now.current?.pinned ? now.current.el : null;
        close();
      }],
      ["click", e => {
        if (e.target instanceof Node && box.current?.contains(e.target)) return close();
        const el = e.target instanceof Element ? e.target.closest<HTMLElement>(MARK) : null;
        if (el && !el.closest("button") && el !== closedBy) show(el, true);
        closedBy = null;
      }],
      ["focusin", e => { const t = e.target as Element; if (t.matches(MARK) && t.matches(":focus-visible")) show(t as HTMLElement, false); }],
      ["focusout", () => { if (now.current && !now.current.pinned) close(); }],
      ["keydown", e => {
        const k = e as KeyboardEvent, t = document.activeElement;
        if (k.key === "Escape" && now.current) { k.stopPropagation(); close(); }
        else if ((k.key === "Enter" || k.key === " ") && t?.matches(MARK)) { k.preventDefault(); show(t as HTMLElement, true); }
      }],
      ["scroll", close],
    ];
    for (const [type, fn] of handlers) document.addEventListener(type, fn, true);
    return () => { clearTimeout(timer); for (const [type, fn] of handlers) document.removeEventListener(type, fn, true); };
  }, []);
  useLayoutEffect(() => {
    const el = box.current;
    if (!open || !el) return;
    const a = open.el.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = `${Math.max(MARGIN, Math.min(a.left + a.width / 2 - w / 2, innerWidth - MARGIN - w))}px`;
    el.style.top = `${a.top - GAP - h >= MARGIN ? a.top - GAP - h : Math.min(a.bottom + GAP, innerHeight - MARGIN - h)}px`;
    open.el.setAttribute("aria-describedby", ID);
    return () => open.el.removeAttribute("aria-describedby");
  }, [open]);
  if (!open) return null;
  const deck = v.settings.deck as RoleId[];
  return createPortal(
    <div ref={box} id={ID} className={`team-preview team-${open.team}${open.pinned ? " is-pinned" : ""}`} role="tooltip">
      <h3>{tokenName(teamToken(open.team))}</h3>
      <ul>{teamWins(open.team, deck, v.settings.rules).map(l => <li key={l}>{l}</li>)}</ul>
    </div>, document.body);
}
