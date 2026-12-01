/** The role reference: every role with its art, team, rule and when it wakes, filterable by team or by this deck. */
import { useEffect, useMemo, useRef, useState } from "react";
import { turnKey } from "../../shared/engine";
import { actionName } from "../../shared/nightActions";
import { describeOrder } from "../../shared/nightOrder";
import { ROLE, ROLES, roleName, type RoleId, type Team } from "../../shared/roles";
import { actsAtNight, rolesInTurn, ROSTER_TURNS, teamShort, TEAMS } from "../app/teams";

const CHAT_WORDS: Record<string, string> = {
  signed: "Once, posts a message the game seals as sent by the player dealt this card.",
  report: "Once, posts a sealed report the game writes from its night look.",
  forge: "Once, posts a message under another role's seal, identical to a real one until the game ends.",
  unsigned: "Once, posts a message with no name on it.",
};
const DAY_WORDS: Record<string, string> = {
  cut: "Once, cuts a player off for a while, exactly as if their connection dropped. Only the results reveal it.",
  swap: "Under the day-swap rule: queues a secret swap of two other players' cards, made as the vote ends.",
};
import { useApp } from "../app/store";
import { ordinal, TeamBadge } from "./bits";
import { IconMoon, IconX } from "./icons";
import { CardFace } from "../cards/RoleArt";
import { offered, useFullLibrary } from "../app/library";

type Filter = "all" | Team | "deck";

export function Modal({ title, onClose, children, className = "", labelledBy }: { title?: string; onClose(): void; children: React.ReactNode; className?: string; labelledBy?: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector<HTMLElement>("[data-autofocus], button, input")?.focus();
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      if (e.key === "Tab" && box.current) {
        const f = [...box.current.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), textarea, select, a[href], [tabindex]:not([tabindex='-1'])")];
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    addEventListener("keydown", on);
    return () => { removeEventListener("keydown", on); prev?.focus?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="modal-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={`modal ${className}`} role="dialog" aria-modal="true" aria-label={labelledBy ? undefined : title} aria-labelledby={labelledBy} ref={box}>
        <button type="button" className="icon-btn modal-close" onClick={onClose} aria-label="Close"><IconX /></button>
        {children}
      </div>
    </div>
  );
}

export function RoleBook() {
  const { dialog, setDialog, view } = useApp();
  const deck = view?.settings.deck ?? [];
  const [filter, setFilter] = useState<Filter>("all");
  const [sel, setSel] = useState<RoleId>(dialog?.kind === "roles" && dialog.role ? dialog.role : ROLES[0].id);
  const [full, setFull] = useFullLibrary();
  const byFilter = useMemo(() => ROLES.filter(r => filter === "all" || (filter === "deck" ? deck.includes(r.id) : r.team === filter)), [filter, deck]);
  // The primary set (plus the deck's cards and the one asked about) first; the extended library when opened.
  const shown = byFilter.filter(r => filter === "deck" || offered(r, deck, full) || r.id === sel);
  const main = shown.filter(r => r.library === "primary" || deck.includes(r.id) || r.id === sel), extra = shown.filter(r => !main.includes(r));
  const hidden = filter === "deck" ? 0 : byFilter.filter(r => !offered(r, deck, false) && r.id !== sel).length;
  const r = ROLE[sel];
  const turn = r ? turnKey(r.id) : undefined;
  const wakeAt = turn ? ROSTER_TURNS.indexOf(turn) : -1;
  const filters: { id: Filter; label: string }[] = [
    { id: "all", label: full ? `All ${ROLES.length}` : `All ${ROLES.filter(r => offered(r, deck, false)).length}` }, ...TEAMS.map(t => ({ id: t as Filter, label: teamShort(t) })),
    ...(deck.length ? [{ id: "deck" as Filter, label: "In this deck" }] : []),
  ];
  const kin = turn ? rolesInTurn(turn).filter(x => x !== r.id) : [];
  // The order in force at this table (the game's, or the lobby's setting), stated beside the default.
  const here = view ? describeOrder(deck, view.game?.order ?? view.settings.nightOrder) : null;
  const hereAt = here && turn ? here.order.indexOf(turn) : -1;
  return (
    <Modal onClose={() => setDialog(null)} className="rolebook" labelledBy="rolebook-title">
      <header className="modal-head">
        <div className="eyebrow">Reference</div>
        <h2 id="rolebook-title">The roles</h2>
        <div className="filters" role="tablist" aria-label="Show">
          {filters.map(f => <button key={f.id} type="button" role="tab" aria-selected={filter === f.id} className={`filter${filter === f.id ? " is-on" : ""}`} onClick={() => setFilter(f.id)}>{f.label}</button>)}
          {(hidden > 0 || full) && filter !== "deck" && (
            <button type="button" className="btn btn-quiet library-toggle" aria-pressed={full} onClick={() => setFull(!full)} title="The primary set is the lean, tested core; the extended library holds every other card, all playable.">
              {full ? "Primary set only" : `Show full library (${hidden} more)`}
            </button>
          )}
        </div>
      </header>
      <div className="rolebook-body">
        <ul className="rolebook-grid" aria-label="Roles">
          {main.map(x => (
            <li key={x.id}>
              <button type="button" className={`rolebook-card team-${x.team}${sel === x.id ? " is-on" : ""}${x.library === "extended" ? " is-extended" : ""}`} title={x.library === "extended" ? `${x.name} (extended library)` : x.name} aria-pressed={sel === x.id} onClick={() => setSel(x.id)}>
                <CardFace role={x.id} width="100%" />
                {x.library === "extended" && <span className="rolebook-ext" aria-label="extended library">Extended</span>}
                {deck.includes(x.id) && <span className="rolebook-in" title="In this room's deck">×{deck.filter(d => d === x.id).length}</span>}
              </button>
            </li>
          ))}
          {extra.length > 0 && <li className="rolebook-ext-head" aria-hidden>Extended library <span>· every card here is playable; the primary set is the lean, tested core</span></li>}
          {extra.map(x => (
            <li key={x.id}>
              <button type="button" className={`rolebook-card team-${x.team}${sel === x.id ? " is-on" : ""}${x.library === "extended" ? " is-extended" : ""}`} title={x.library === "extended" ? `${x.name} (extended library)` : x.name} aria-pressed={sel === x.id} onClick={() => setSel(x.id)}>
                <CardFace role={x.id} width="100%" />
                {x.library === "extended" && <span className="rolebook-ext" aria-label="extended library">Extended</span>}
                {deck.includes(x.id) && <span className="rolebook-in" title="In this room's deck">×{deck.filter(d => d === x.id).length}</span>}
              </button>
            </li>
          ))}
        </ul>
        <article key={sel} className="rolebook-detail" aria-live="polite">
          <CardFace role={sel} className="rolebook-face" />
          <div>
            <h3>{r.name}</h3>
            <TeamBadge team={r.team} />
            <p className="rolebook-rule">{r.rules}</p>
            <dl>
              <dt>At night</dt>
              <dd>{wakeAt >= 0 ? <><IconMoon size={14} /> By default, {ordinal(wakeAt + 1)} of the roster's {ROSTER_TURNS.length} night turns: “{actionName(turn!)}”{r.twinOf ? `, the ${roleName(r.twinOf)}'s turn (a shadow twin)` : ""}{kin.length ? `. Also in this turn: ${kin.map(roleName).join(", ")}` : ""}.{hereAt >= 0 && <> At this table: <b>{ordinal(hereAt + 1)}</b> of {here!.order.length} turns{here!.isDefault ? "" : " (the host changed the night order)"}.</>}</> : "Sleeps through the night."}</dd>
              {r.steps && actsAtNight(r) && <><dt>Steps</dt><dd>{r.steps.map(s => `${s.title}${s.optional ? " (may decline)" : ""}`).join(" → ")}</dd></>}
              {r.looksAs && <><dt>When looked at</dt><dd>Shows as a {roleName(r.looksAs)} (except to the Werewolf team).</dd></>}
              {r.vote && <><dt>At the vote</dt><dd>{r.vote.weight ? `Whoever holds it votes ${r.vote.weight === 2 ? "twice" : `${r.vote.weight} times`}.` : r.vote.takesTargetDown ? "If eliminated, takes their vote target down too." : "Protects whoever they vote for."}</dd></>}
              {r.chat && <><dt>In the day</dt><dd>{CHAT_WORDS[r.chat] ?? r.chat}</dd></>}
              {r.dayPower && <><dt>In the day</dt><dd>{DAY_WORDS[r.dayPower] ?? r.dayPower}</dd></>}
              {r.decoy && <><dt>If eliminated</dt><dd>Its team wins the main result outright.</dd></>}
              {r.heir && <><dt>At dawn</dt><dd>Becomes a Phoenix if no player holds one.</dd></>}
              {r.win && <><dt>Wins</dt><dd>{r.win === "markEliminated" ? "If the seat it marked is eliminated and its holder is not." : "Exactly when the seat it bonded to wins."}</dd></>}
              {r.max < 12 && <><dt>Copies</dt><dd>Up to {r.max} in a deck.</dd></>}
            </dl>
          </div>
        </article>
      </div>
    </Modal>
  );
}
