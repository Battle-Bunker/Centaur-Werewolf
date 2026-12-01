/**
 * A role in icon form, for the deck lists (the lobby's deck builder and the roster of the roles in play): the square
 * thumbnail, an optional count on its corner and, unless a click is given another job, the full printed card with the
 * complete rule on hover, keyboard focus or a tap.
 *
 * STAND-IN: the shared `RoleIcon` component (branch feat/role-icon) is to be the one way to draw a role as an icon.
 * It was not available when this was written, so the deck lists draw every role through this one wrapper and nothing
 * else here touches the card primitives. When RoleIcon lands, replace the body of `RoleToken` with it.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { ROLE, TEAM_NAME, type RoleId } from "../../shared/roles";
import { CardFace, thumbSrc } from "../cards/RoleArt";

export function RoleToken({ role, count, className = "", onOpen, title }: {
  role: RoleId;
  /** Shown on the corner (how many copies are in the deck). */
  count?: number;
  className?: string;
  /** Give the click another job (the lobby opens the role reference); the card is then not shown on hover. */
  onOpen?(): void;
  title?: string;
}) {
  const r = ROLE[role];
  const at = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<false | "hover" | "pinned">(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const later = (fn: () => void, ms: number) => { if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(fn, ms); };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    const away = (e: PointerEvent) => { if (!at.current?.contains(e.target as Node)) close(); };
    addEventListener("keydown", key); addEventListener("pointerdown", away); addEventListener("scroll", close, true); addEventListener("resize", close);
    return () => { removeEventListener("keydown", key); removeEventListener("pointerdown", away); removeEventListener("scroll", close, true); removeEventListener("resize", close); };
  }, [open]);
  const label = `${r?.name ?? role}${count && count > 1 ? `, ${count} in the deck` : ""}`;
  if (onOpen) {
    return (
      <button type="button" className={`role-token ${className}`} onClick={onOpen} title={title} aria-label={label}>
        <img src={thumbSrc(role)} alt="" loading="lazy" draggable={false} />
        {!!count && <span className="deck-role-count" aria-hidden>{count}</span>}
      </button>
    );
  }
  return (
    <button type="button" ref={at} className={`role-token ${className}${open ? " is-open" : ""}`} aria-label={`${label}. ${r?.blurb ?? ""}`} aria-expanded={!!open}
      onPointerEnter={e => { if (e.pointerType === "mouse") later(() => setOpen(o => o || "hover"), 140); }}
      onPointerLeave={e => { if (e.pointerType === "mouse") later(() => setOpen(o => (o === "hover" ? false : o)), 80); }}
      onFocus={e => { if (e.currentTarget.matches(":focus-visible")) setOpen(o => o || "hover"); }}
      onBlur={() => setOpen(false)}
      onClick={() => { if (timer.current) clearTimeout(timer.current); setOpen(o => (o === "pinned" ? false : "pinned")); }}>
      <img src={thumbSrc(role)} alt="" loading="lazy" draggable={false} />
      {!!count && <span className="deck-role-count" aria-hidden>{count}</span>}
      {open && r && <RoleCardPop role={role} anchor={at.current} />}
    </button>
  );
}

/** The full card and rule, floated beside its icon: above when there is room, else below; never off the screen. */
function RoleCardPop({ role, anchor }: { role: RoleId; anchor: HTMLElement | null }) {
  const r = ROLE[role];
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ left: 0, top: 0, visibility: "hidden" });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !anchor) return;
    const a = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, gap = 10, edge = 8;
    const left = Math.max(edge, Math.min(innerWidth - w - edge, a.left + a.width / 2 - w / 2));
    const above = a.top - gap - h, below = a.bottom + gap;
    const top = above >= edge ? above : below + h <= innerHeight - edge ? below : Math.max(edge, innerHeight - h - edge);
    setPos({ left, top });
  }, [anchor, role]);
  // In the document's theme scope (the app sets data-theme on the root), so both themes apply.
  return createPortal(
    <div className={`role-pop team-${r.team}`} ref={box} style={pos} role="tooltip">
      <CardFace role={role} className="role-pop-card" />
      <div className="role-pop-text">
        <b className="role-pop-name">{r.name}</b>
        <span className="team-badge"><span className="team-pip" aria-hidden />{TEAM_NAME[r.team]}</span>
        <p>{r.rules}</p>
      </div>
    </div>,
    document.body,
  );
}
