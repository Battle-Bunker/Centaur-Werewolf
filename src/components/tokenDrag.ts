/**
 * Carrying a suspicion token over the board by hand: pressed on its pile in the bar (RolesInPlay.tsx) or on the place
 * it lies (TokenTray, Tokens.tsx), it lifts, follows the pointer, and snaps to the seat or centre card it is let go
 * over. Let go over the bar it goes back to its pile; let go anywhere else it returns to where it was.
 *
 * The page marks its parts, and this file only reads the marks:
 *   data-token-drop="<tokenKey>"   a seat or a centre card: somewhere a token can be put
 *   data-token-bar                 the bar
 *   data-token="<token>"           a token, in a place or on its pile
 *
 * What is carried is a copy of the token, moved without React, so a carry never re-renders the table. A press that
 * does not move is left alone: it stays the click it always was (the menu, the card's preview).
 */
import type { PointerEvent as ReactPointerEvent } from "react";
import { tokenKey, tokenSlot } from "../../shared/suspicions";
import type { Slot } from "../../shared/roles";

/** How far a press moves before it is a carry (a finger is less steady), and how near a place counts as on it. */
const START = { mouse: 4, touch: 8 }, REACH = 14;
/** On <html> while a token is carried: the cursor, the places that can take it, and no previews (rolePreview.tsx). */
const CARRYING = "carrying";

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const inside = (r: DOMRect, x: number, y: number, by = 0) => x >= r.left - by && x <= r.right + by && y >= r.top - by && y <= r.bottom + by;
const tokenIn = (box: Element | null, token: string) => box?.querySelector<HTMLElement>(`[data-token="${CSS.escape(token)}"]`) ?? null;
const placeEl = (key: string) => document.querySelector<HTMLElement>(`[data-token-drop="${CSS.escape(key)}"]`);
const barEl = () => document.querySelector<HTMLElement>("[data-token-bar]");

/** What lies under the pointer: a place, the bar, or nothing. Of two places in reach, the nearer. */
function under(x: number, y: number): HTMLElement | null {
  const bar = barEl();
  if (bar && inside(bar.getBoundingClientRect(), x, y)) return bar;
  let best: HTMLElement | null = null, near = Infinity;
  for (const el of document.querySelectorAll<HTMLElement>("[data-token-drop]")) {
    const r = el.getBoundingClientRect();
    if (!inside(r, x, y, REACH)) continue;
    const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
    if (d < near) { near = d; best = el; }
  }
  return best;
}

/** Starts following a press on a token. `from`: where it lies (null: its pile). `move` is the board's (tokenBoard.ts). */
export function pressToken(e: ReactPointerEvent<HTMLElement>, token: string, from: Slot | null, move: (token: string, from: Slot | null, to: Slot | null) => void) {
  if (e.button !== 0 || !e.isPrimary || document.documentElement.hasAttribute(`data-${CARRYING}`)) return;
  const source = e.currentTarget, id = e.pointerId, x0 = e.clientX, y0 = e.clientY;
  const slack = e.pointerType === "mouse" ? START.mouse : START.touch;
  let copy: HTMLElement | null = null, over: HTMLElement | null = null, home = source.getBoundingClientRect();

  const lift = () => {
    home = source.getBoundingClientRect();
    copy = source.cloneNode(true) as HTMLElement;
    copy.removeAttribute("data-token");
    copy.setAttribute("aria-hidden", "true");
    copy.classList.add("is-carried");
    // Measured without the scale of a hovered seat: the token is the same size everywhere.
    Object.assign(copy.style, { left: `${home.left + home.width / 2 - source.offsetWidth / 2}px`, top: `${home.top + home.height / 2 - source.offsetHeight / 2}px`, width: `${source.offsetWidth}px`, height: `${source.offsetHeight}px`, margin: "0" });
    document.querySelector(".app")!.appendChild(copy);
    document.documentElement.setAttribute(`data-${CARRYING}`, "");
    if (from) source.setAttribute("data-lifted", "");
    try { source.setPointerCapture(id); } catch { /* the pointer has gone */ }
  };
  const aim = (el: HTMLElement | null) => {
    if (el === over) return;
    over?.removeAttribute("data-token-over");
    over = el;
    over?.setAttribute("data-token-over", "");
  };
  const onMove = (m: PointerEvent) => {
    if (m.pointerId !== id) return;
    if (!copy) { if (Math.hypot(m.clientX - x0, m.clientY - y0) < slack) return; lift(); }
    copy!.style.translate = `${m.clientX - x0}px ${m.clientY - y0}px`;
    aim(under(m.clientX, m.clientY));
  };
  /** The copy glides onto `to` (hidden until it lands), or fades where there is nothing to land on. */
  const land = (to: HTMLElement | null) => {
    const c = copy!;
    const end = () => { c.remove(); to?.removeAttribute("data-landing"); source.removeAttribute("data-lifted"); };
    if (calm()) return end();
    const a = c.getBoundingClientRect(), b = to?.getBoundingClientRect();
    if (to && !to.closest("[data-token-bar]")) to.setAttribute("data-landing", "");
    c.classList.add("is-landing");
    const [dx, dy] = c.style.translate.split(" ").map(parseFloat);
    const there = b ? { translate: `${dx + b.left + b.width / 2 - a.left - a.width / 2}px ${dy + b.top + b.height / 2 - a.top - a.height / 2}px`, scale: "1" } : { translate: c.style.translate, scale: ".5", opacity: "0" };
    c.animate([{ translate: c.style.translate, scale: getComputedStyle(c).scale }, there], { duration: 190, easing: "cubic-bezier(.2, 1.1, .4, 1)", fill: "forwards" }).finished.then(end, end);
  };
  const stop = () => {
    removeEventListener("pointermove", onMove); removeEventListener("pointerup", onUp); removeEventListener("pointercancel", onCancel);
    removeEventListener("keydown", onKey, true);
    document.documentElement.removeAttribute(`data-${CARRYING}`);
  };
  const back = () => { stop(); if (copy) { aim(null); land(from ? source : tokenIn(barEl(), token)); } };
  const onCancel = (c: PointerEvent) => { if (c.pointerId === id) back(); };
  const onKey = (k: KeyboardEvent) => { if (k.key === "Escape" && copy) { k.preventDefault(); k.stopPropagation(); swallowClick(false); back(); } };
  const onUp = (u: PointerEvent) => {
    if (u.pointerId !== id) return;
    if (!copy) return stop();
    swallowClick(true);
    const target = under(u.clientX, u.clientY), key = target?.dataset.tokenDrop ?? null, bar = !!target && key === null;
    if (!target || (bar && !from) || (from && key === tokenKey(from))) return back();
    stop(); aim(null);
    move(token, from, key === null ? null : tokenSlot(key));
    // Once the board shows the change, the token is in its new place: land there.
    requestAnimationFrame(() => land(tokenIn(key === null ? barEl() : placeEl(key), token)));
  };
  addEventListener("pointermove", onMove); addEventListener("pointerup", onUp); addEventListener("pointercancel", onCancel);
  addEventListener("keydown", onKey, true);
}

/** The click a browser makes of the press that carried a token is not a click on anything. `released`: the button is up already (not after Escape). */
function swallowClick(released: boolean) {
  const eat = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); };
  addEventListener("click", eat, { capture: true, once: true });
  const off = () => setTimeout(() => removeEventListener("click", eat, true), 60);
  if (released) off();
  else for (const up of ["pointerup", "pointercancel"]) addEventListener(up, off, { once: true, capture: true });
}
