/**
 * The night order, in the lobby: the night actions of the current deck in the order their turns will be taken, each
 * with its name, the cards of the deck that perform it (never who will hold them) and what happens. The host reorders
 * by dragging a row's handle, with the arrow keys on the handle, or with the up and down buttons; everyone else reads
 * it. Warnings appear on the row they concern while it is dragged and after; an order the engine cannot run is not
 * accepted. Every change is a registry command (setup.setNightOrder, setup.moveNightAction, setup.resetNightOrder).
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { NIGHT_PHASES, type ActionId } from "../../shared/nightActions";
import { describeOrder, moveInOrder, nightOrderProblem, sameOrder } from "../../shared/nightOrder";
import { ROLE } from "../../shared/roles";
import { useApp, type View } from "../app/store";
import { CommandButton } from "./bits";
import { IconUndo, IconWarn } from "./icons";
import "../styles/nightorder.css";

const Grip = () => <svg aria-hidden width="14" height="18" viewBox="0 0 14 18" fill="currentColor"><circle cx="4" cy="4" r="1.5" /><circle cx="10" cy="4" r="1.5" /><circle cx="4" cy="9" r="1.5" /><circle cx="10" cy="9" r="1.5" /><circle cx="4" cy="14" r="1.5" /><circle cx="10" cy="14" r="1.5" /></svg>;
const Arrow = ({ down }: { down?: boolean }) => <svg aria-hidden width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={down ? { transform: "rotate(180deg)" } : undefined}><path d="m6 14 6-6 6 6" /></svg>;
const phaseName = (id: string) => NIGHT_PHASES.find(p => p.id === id)?.name ?? id;

export function NightOrder({ v, host }: { v: View; host: boolean }) {
  const { exec, toast } = useApp();
  const deck = v.settings.deck, stored = v.settings.nightOrder ?? null;
  /** The order shown while a change is on its way to the server, or while a row is being dragged. */
  const [local, setLocal] = useState<ActionId[] | null>(null);
  const [dragging, setDragging] = useState<ActionId | null>(null);
  const [said, setSaid] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const focusNext = useRef<ActionId | null>(null);
  /** What a drag in progress needs from the latest render. */
  const drag = useRef<{ local: ActionId[]; commit(next: ActionId[], moved: ActionId): Promise<void> }>({ local: [], commit: async () => {} });
  const d = useMemo(() => describeOrder(deck, local ?? stored), [deck, stored, local]);
  // Once the server's order is the one shown, the local copy has done its job.
  useEffect(() => { if (local && !dragging && sameOrder(describeOrder(deck, stored).order, local)) setLocal(null); }, [deck, stored, local, dragging]);
  useEffect(() => {
    if (!focusNext.current) return;
    list.current?.querySelector<HTMLElement>(`[data-handle="${focusNext.current}"]`)?.focus();
    focusNext.current = null;
  });
  const blocked = nightOrderProblem(deck, d.order);

  const commit = async (next: ActionId[], moved: ActionId) => {
    if (sameOrder(next, describeOrder(deck, stored).order)) { setLocal(null); return; }
    const problem = nightOrderProblem(deck, next);
    if (problem) { setLocal(null); toast(problem, "error"); setSaid(`Not moved. ${problem}`); return; }
    setLocal(next);
    const name = d.turns.find(t => t.action.id === moved)?.action.name ?? moved;
    try {
      await exec("setup.setNightOrder", { order: next });
      setSaid(`${name} is now turn ${next.indexOf(moved) + 1} of ${next.length}.`);
    } catch { setLocal(null); }
  };
  const step = (id: ActionId, to: number) => {
    if (to < 1 || to > d.order.length || to === d.order.indexOf(id) + 1) return;
    focusNext.current = id;
    void commit(moveInOrder(d.order, id, to), id);
  };
  const onKey = (e: KeyboardEvent, id: ActionId) => {
    const at = d.order.indexOf(id) + 1;
    const to = e.key === "ArrowUp" ? at - 1 : e.key === "ArrowDown" ? at + 1 : e.key === "Home" ? 1 : e.key === "End" ? d.order.length : null;
    if (to === null) return;
    e.preventDefault();
    step(id, to);
  };
  // Dragging: the row follows the pointer by changing place in the list as it crosses the middle of its neighbours.
  // The pointer is followed on the window, not the handle: a row that changes place is re-inserted in the document,
  // which would end a pointer capture on its handle.
  const onDown = (e: PointerEvent<HTMLButtonElement>, id: ActionId) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    e.currentTarget.focus();
    setLocal(d.order);
    setDragging(id);
  };
  drag.current = { local: local ?? d.order, commit };
  useEffect(() => {
    if (!dragging) return;
    const id = dragging;
    // The panel the list scrolls in: near its top or bottom edge, the drag scrolls it along.
    let scroller: HTMLElement | null = list.current;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    const move = (e: globalThis.PointerEvent) => {
      if (!list.current) return;
      if (scroller) { const box = scroller.getBoundingClientRect(); if (e.clientY < box.top + 48) scroller.scrollBy(0, -14); else if (e.clientY > box.bottom - 48) scroller.scrollBy(0, 14); }
      const others = [...list.current.querySelectorAll<HTMLElement>("[data-row]")].filter(r => r.dataset.row !== id);
      let to = others.findIndex(r => { const b = r.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; });
      if (to < 0) to = others.length;
      const next = moveInOrder(drag.current.local, id, to + 1);
      if (!sameOrder(next, drag.current.local)) setLocal(next);
    };
    const up = () => { setDragging(null); focusNext.current = id; void drag.current.commit(drag.current.local, id); };
    const cancel = () => { setDragging(null); setLocal(null); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", cancel); };
  }, [dragging]);

  if (!d.order.length) return null;
  return (
    <section className={`night-order${host ? " is-host" : ""}${dragging ? " is-sorting" : ""}`} aria-labelledby="night-order-title">
      <div className="section-head">
        <h2 className="section-title" id="night-order-title">Night order <span className="count">{d.order.length}</span></h2>
        <span className={`quiet small${d.isDefault ? "" : " warn-text"}`}>{d.isDefault ? "The default order" : "Changed from the default"}</span>
      </div>
      <p className="quiet small">
        The night's turns, first to last, for this deck. Everyone sees the order; nobody sees who performs what.
        {host ? " Drag a turn by its handle, or focus the handle and press ↑ or ↓." : " Only the host can change it."}
      </p>
      {blocked && <p className="foot-problem" role="alert">{blocked}</p>}
      <ol className="order-list" ref={list}>
        {d.turns.map(t => {
          const id = t.action.id, moved = !d.isDefault && t.position !== t.defaultPosition;
          return (
            <li key={id} data-row={id} className={`order-row${dragging === id ? " is-dragging" : ""}${t.issues.length ? " has-issue" : ""}${moved ? " is-moved" : ""}`}>
              <span className="order-n" aria-hidden>{t.position}</span>
              {host && (
                <button type="button" className="order-handle" data-handle={id} title="Drag to move, or press ↑ ↓ (Home and End jump to the ends)"
                  aria-label={`${t.action.name}: turn ${t.position} of ${d.order.length}. Press up or down arrow to move it.`}
                  onKeyDown={e => onKey(e, id)} onPointerDown={e => onDown(e, id)}>
                  <Grip />
                </button>
              )}
              <span className="order-arts" title={`Performed by: ${t.performers.map(r => ROLE[r].name).join(", ")}`}>
                {t.performers.slice(0, 3).map(r => <img key={r} src={`/art/${r}.webp`} alt="" loading="lazy" />)}
                {t.performers.length > 3 && <i>+{t.performers.length - 3}</i>}
              </span>
              <div className="order-text">
                <b>{t.action.name}</b>
                <span className="order-who">{t.performers.map(r => ROLE[r].name).join(", ")} <i className="order-phase">· {phaseName(t.action.phase)}{moved ? ` · by default turn ${t.defaultPosition}` : ""}</i></span>
                <span className="quiet order-does">{t.action.description}</span>
                {t.riders.length > 0 && <span className="quiet order-does">Inside this turn: {t.riders.map(r => r.name).join(", ")}.</span>}
                {t.issues.map(i => <span key={i.rule} className={`order-issue is-${i.level}`} role="note"><IconWarn size={13} /> {i.text}</span>)}
              </div>
              {host && (
                <span className="order-nudge">
                  <button type="button" className="btn btn-quiet" aria-label={`Move ${t.action.name} earlier`} disabled={t.position === 1} onClick={() => step(id, t.position - 1)}><Arrow /></button>
                  <button type="button" className="btn btn-quiet" aria-label={`Move ${t.action.name} later`} disabled={t.position === d.order.length} onClick={() => step(id, t.position + 1)}><Arrow down /></button>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {host && <div className="row"><CommandButton id="setup.resetNightOrder" variant="plain" icon={<IconUndo size={16} />}>Reset to the default order</CommandButton></div>}
      <span className="sr-only" role="status" aria-live="polite">{said}</span>
    </section>
  );
}
