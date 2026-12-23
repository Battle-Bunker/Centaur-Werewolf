/**
 * The preview every role icon opens: the role's full card beside the complete description of what it does
 * (RoleDetail). ONE layer for the whole app, created the first time a preview opens:
 *
 * - Role icons do nothing themselves. `RoleIcon` only marks its element with `data-role-icon="<role id>"`; this module
 *   listens ONCE on the document and finds the icon under the pointer or the focus. A table of two hundred icons
 *   costs two hundred attributes, no listeners and no mounted popovers.
 * - The preview is rendered into its own element at the end of <body> (its own React root, position: fixed, above
 *   every other layer), so no overflow container clips it and it needs no provider: an icon rendered anywhere, in any
 *   tree, has it. It is given a role id and nothing else, so it cannot show anything about a table.
 * - One preview at a time: opening one replaces the other.
 *
 * How it opens:
 * - mouse: after a short delay over an icon, or anywhere on a control (button, link, option…) whose own content is
 *   exactly one icon (a role chip, a gallery card). It never takes the pointer (pointer-events: none), so the click on a control still acts; pressing closes it.
 * - keyboard: at once when an icon, or such a control, takes focus (:focus-visible), and when the
 *   arrow keys move a combobox's selection onto an option holding one. Escape closes it (and nothing else that time).
 * - touch: a long press on any icon (the tap it would have made is swallowed); a tap, or a click, on an icon that is
 *   not inside a control. These open it PINNED: a small dialog that takes the pointer, scrolls inside and is closed by
 *   its button, Escape or a press anywhere else. Enter or Space on a focused icon pins it too.
 */
import { useLayoutEffect, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ROLE } from "../../shared/roles";
import { RoleDetail } from "./RoleDetail";

/** The attribute that makes an element a role icon. Only RoleIcon sets it. */
export const ICON_ATTR = "data-role-icon";
/** The id of the open preview: what `aria-describedby` on the icon (or its control) points at. */
export const PREVIEW_ID = "role-preview";

const ICON = `[${ICON_ATTR}]`;
/** Things that act when pressed: an icon inside one previews on hover and long press, and never takes the press. */
export const CONTROL = "button, a[href], summary, label, select, [role='button'], [role='option'], [role='tab'], [role='radio'], [role='menuitem']";
const HOVER_DELAY = 380, WARM_DELAY = 90, WARM_FOR = 400, LONG_PRESS = 450, SLOP = 10, MARGIN = 8, GAP = 10, NARROW = 340;

type Mode = "hover" | "focus" | "pinned";
interface Open { n: number; role: string; anchor: HTMLElement; described: HTMLElement | null; hadDescription: string | null; mode: Mode }

let open: Open | null = null;
let layer: HTMLElement | null = null, root: Root | null = null, box: HTMLElement | null = null;
let count = 0;
let timer: ReturnType<typeof setTimeout> | undefined, pending: HTMLElement | null = null, warmUntil = 0;
let press: { timer: ReturnType<typeof setTimeout>; x: number; y: number } | null = null;
let swallowClick = false, justClosed: HTMLElement | null = null, lastPointer = "mouse";
let watch: ReturnType<typeof setInterval> | undefined, frame = 0, quiet = false;

const live = (el: Element) => !el.closest("[inert]");
const controlOf = (icon: Element) => icon.closest<HTMLElement>(CONTROL);
/**
 * The icon a whole control stands for: its only icon, when that icon is the control's own content (a direct child:
 * a role chip, a gallery card, a palette row). A control that merely CONTAINS icons somewhere inside (a seat tile
 * with its pins and its face-down card) previews only under the icon itself, never from the rest of the tile.
 */
const soleIcon = (control: Element) => { const all = [...control.querySelectorAll<HTMLElement>(ICON)].filter(live); return all.length === 1 && all[0].parentElement === control ? all[0] : null; };
/** The icon a pointer at `target` is on: the icon itself, or the only icon of the control it is on. */
function iconAt(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  const own = target.closest<HTMLElement>(ICON);
  if (own) return live(own) ? own : null;
  const control = target.closest(CONTROL);
  return control ? soleIcon(control) : null;
}
/** What the preview is placed beside: the whole control when the icon is its only one, otherwise the icon. */
const boxOf = (icon: HTMLElement) => { const c = controlOf(icon); return c && soleIcon(c) === icon ? c : icon; };
const inLayer = (t: EventTarget | null) => t instanceof Node && !!layer?.contains(t);

function place() {
  if (!open || !box) return;
  const a = boxOf(open.anchor).getBoundingClientRect();
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  if (a.bottom < 0 || a.top > vh || a.right < 0 || a.left > vw) return close();
  box.style.maxHeight = `${vh - 2 * MARGIN}px`;
  box.style.width = "";
  const right = vw - MARGIN - GAP - a.right, left = a.left - GAP - MARGIN;
  let w = box.offsetWidth, h = box.offsetHeight;
  let x: number, y: number, side: string;
  const beside = (room: number) => room >= w || (room >= NARROW && (box!.style.width = `${Math.floor(room)}px`, w = box!.offsetWidth, h = box!.offsetHeight, true));
  const midX = () => a.left + a.width / 2 - w / 2, midY = () => a.top + a.height / 2 - h / 2;
  // Beside the icon, at full width or (rather than cover what is above and below it) narrower; else below or above.
  if (right >= w) { side = "right"; x = a.right + GAP; y = midY(); }
  else if (left >= w) { side = "left"; x = a.left - GAP - w; y = midY(); }
  else if (right >= left && beside(right)) { side = "right"; x = a.right + GAP; y = midY(); }
  else if (beside(left)) { side = "left"; x = a.left - GAP - w; y = midY(); }
  else if (a.bottom + GAP + h <= vh - MARGIN) { side = "below"; x = midX(); y = a.bottom + GAP; }
  else if (a.top - GAP - h >= MARGIN) { side = "above"; x = midX(); y = a.top - GAP - h; }
  // Nowhere clear of the icon (a phone): the side with more room, as far from the icon as the screen allows.
  else { side = "over"; x = midX(); y = a.top + a.height / 2 < vh / 2 ? vh : 0; }
  box.style.left = `${Math.round(Math.max(MARGIN, Math.min(x, vw - MARGIN - w)))}px`;
  box.style.top = `${Math.round(Math.max(MARGIN, Math.min(y, vh - MARGIN - h)))}px`;
  box.dataset.side = side;
}
const replace = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(place); };

function Preview({ o }: { o: Open }) {
  const ref = useRef<HTMLDivElement>(null);
  const pinned = o.mode === "pinned", r = ROLE[o.role];
  useLayoutEffect(() => {
    box = ref.current;
    place();
    if (pinned) ref.current?.focus({ preventScroll: true });
    return () => { box = null; };
  }, [o, pinned]);
  return (
    <div ref={ref} id={PREVIEW_ID} className={`role-preview is-${o.mode}`} role={pinned ? "dialog" : "tooltip"} aria-label={pinned ? `${r.name}: the card in full` : undefined} tabIndex={pinned ? -1 : undefined}>
      {pinned && <button type="button" className="icon-btn role-preview-close" aria-label="Close" onClick={() => close(true)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg></button>}
      <RoleDetail role={o.role} />
    </div>
  );
}

function show(anchor: HTMLElement, mode: Mode, described?: HTMLElement | null) {
  // Nothing opens under a token that is being carried over the board (src/components/tokenDrag.ts).
  if (document.documentElement.hasAttribute("data-carrying")) return;
  const role = anchor.getAttribute(ICON_ATTR) ?? "";
  if (!ROLE[role] || !anchor.isConnected) return;
  if (open && open.anchor === anchor && open.mode === mode) return;
  release();
  const d = mode === "pinned" ? null : described ?? controlOf(anchor) ?? anchor;
  open = { n: ++count, role, anchor, described: d, hadDescription: d?.getAttribute("aria-describedby") ?? null, mode };
  d?.setAttribute("aria-describedby", [open.hadDescription, PREVIEW_ID].filter(Boolean).join(" "));
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "role-preview-layer";
    document.body.appendChild(layer);
    root = createRoot(layer);
  }
  root!.render(<Preview key={open.n} o={open} />);
  clearInterval(watch);
  // The icon can go away, or be covered, without the pointer or the focus moving.
  watch = setInterval(() => {
    if (!open) return;
    const a = open.anchor;
    if (!a.isConnected || !a.getClientRects().length || !live(a)) return close();
    if (open.mode === "hover" && !boxOf(a).matches(":hover")) close();
  }, 400);
}
/** Undo what the open preview did to the page, without removing it. */
function release() {
  if (!open) return;
  const { described, hadDescription } = open;
  if (described) { if (hadDescription) described.setAttribute("aria-describedby", hadDescription); else described.removeAttribute("aria-describedby"); }
}
function close(refocus = false) {
  clearTimeout(timer); pending = null;
  if (!open) return;
  const was = open;
  release();
  open = null;
  clearInterval(watch);
  warmUntil = Date.now() + WARM_FOR;
  root?.render(null);
  // Focus goes back to where it was, without that reopening the preview just closed.
  if (refocus && was.mode === "pinned") { quiet = true; (was.anchor.tabIndex >= 0 ? was.anchor : controlOf(was.anchor))?.focus({ preventScroll: true }); quiet = false; }
}
const stopPress = () => { if (press) { clearTimeout(press.timer); press = null; } };

function onPointerOver(e: PointerEvent) {
  lastPointer = e.pointerType;
  if (e.pointerType === "touch" || open?.mode === "pinned" || inLayer(e.target)) return;
  const icon = iconAt(e.target);
  if (icon === (pending ?? (open?.mode === "hover" ? open.anchor : null))) return;
  clearTimeout(timer); pending = null;
  if (open?.mode === "hover") close();
  if (!icon || open?.anchor === icon) return;
  pending = icon;
  timer = setTimeout(() => { pending = null; show(icon, "hover"); }, Date.now() < warmUntil ? WARM_DELAY : HOVER_DELAY);
}
function onPointerOut(e: PointerEvent) {
  if (e.relatedTarget || e.pointerType === "touch") return;
  clearTimeout(timer); pending = null;
  if (open?.mode === "hover") close();
}
function onPointerDown(e: PointerEvent) {
  lastPointer = e.pointerType;
  justClosed = null; swallowClick = false;
  stopPress();
  if (inLayer(e.target)) return;
  clearTimeout(timer); pending = null;
  if (open) { if (open.mode === "pinned") justClosed = open.anchor; close(); }
  if (e.pointerType !== "touch") return;
  const icon = iconAt(e.target);
  if (!icon) return;
  press = { x: e.clientX, y: e.clientY, timer: setTimeout(() => { press = null; swallowClick = true; show(icon, "pinned"); }, LONG_PRESS) };
}
function onPointerMove(e: PointerEvent) {
  if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > SLOP) stopPress();
  // Held long enough for its card, then carried off as a token: the card makes way.
  if (open && document.documentElement.hasAttribute("data-carrying")) close();
}
function onPointerUp() {
  stopPress();
  // A long press that opened the preview is not also a tap; the click it would make (if any) is dropped.
  if (swallowClick) setTimeout(() => { swallowClick = false; }, 500);
}
function onClick(e: MouseEvent) {
  if (swallowClick) { swallowClick = false; e.preventDefault(); e.stopPropagation(); return; }
  if (inLayer(e.target) || !(e.target instanceof Element)) return;
  const icon = e.target.closest<HTMLElement>(ICON);
  if (!icon || !live(icon) || controlOf(icon)) return;
  if (justClosed === icon) { justClosed = null; return; }
  show(icon, "pinned");
}
function onContextMenu(e: MouseEvent) {
  // A long press on a picture asks a phone for its "save image" menu.
  if (lastPointer === "touch" && (press || swallowClick || iconAt(e.target))) e.preventDefault();
}

/** The option an arrow key just moved a combobox's selection to. */
function syncCombobox() {
  const box = document.activeElement;
  if (!(box instanceof HTMLElement) || box.getAttribute("role") !== "combobox") return;
  const list = document.getElementById(box.getAttribute("aria-controls") ?? "");
  const option = list?.querySelector("[role='option'][aria-selected='true']");
  const icon = option ? soleIcon(option) : null;
  if (icon) show(icon, "focus", box);
  else if (open?.mode === "focus") close();
}
function onFocusIn(e: FocusEvent) {
  const t = e.target;
  if (!(t instanceof HTMLElement) || inLayer(t) || quiet || open?.mode === "pinned") return;
  let visible = true;
  try { visible = t.matches(":focus-visible"); } catch { /* an old browser: treat every focus as the keyboard's */ }
  if (!visible) return;
  const icon = t.matches(ICON) ? t : t.matches(CONTROL) ? soleIcon(t) : null;
  if (icon && live(icon)) { clearTimeout(timer); pending = null; show(icon, "focus"); }
}
function onFocusOut() {
  if (open?.mode === "focus") close();
}
const MOVES = ["ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"];
function onKeyDown(e: KeyboardEvent) {
  if (e.key === "Escape") {
    clearTimeout(timer); pending = null;
    if (!open) return;
    e.preventDefault(); e.stopPropagation();
    return close(true);
  }
  // Tabbing out of a pinned preview closes it. (Not any loss of focus: the tap that ends a long press moves focus too.)
  if (e.key === "Tab" && open?.mode === "pinned") requestAnimationFrame(() => { if (open?.mode === "pinned" && !inLayer(document.activeElement)) close(); });
  const a = document.activeElement;
  if ((e.key === "Enter" || e.key === " ") && a instanceof HTMLElement && a.matches(ICON) && !controlOf(a)) { e.preventDefault(); return show(a, "pinned"); }
  if (a?.getAttribute("role") === "combobox") {
    if (MOVES.includes(e.key)) requestAnimationFrame(syncCombobox);
    else if (open?.mode === "focus" && open.described === a && e.key.length === 1) close();
  }
}
function onScroll(e: Event) {
  if (open && !inLayer(e.target)) replace();
}

let installed = false;
/** Start listening. Called when the RoleIcon module loads, so nothing that renders a role icon can be without it. */
export function installRolePreview() {
  if (installed || typeof document === "undefined") return;
  installed = true;
  const on = <K extends keyof DocumentEventMap>(type: K, fn: (e: DocumentEventMap[K]) => void, passive = false) => document.addEventListener(type, fn, { capture: true, passive });
  on("pointerover", onPointerOver, true);
  on("pointerout", onPointerOut, true);
  on("pointerdown", onPointerDown, true);
  on("pointermove", onPointerMove, true);
  on("pointerup", onPointerUp, true);
  on("pointercancel", onPointerUp, true);
  on("click", onClick);
  on("contextmenu", onContextMenu);
  on("focusin", onFocusIn, true);
  on("focusout", onFocusOut, true);
  on("keydown", onKeyDown);
  on("scroll", onScroll, true);
  window.addEventListener("resize", () => { if (open) replace(); });
  window.addEventListener("blur", () => { if (open && open.mode !== "pinned") close(); });
}
