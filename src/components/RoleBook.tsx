/**
 * The character gallery: every role, browsed by team (the tabs) and by four facets of what it does (shared/traits.ts,
 * docs/design/character-gallery.md), with its full card beside the grid. For the host in the lobby it is also a deck
 * builder: every card has a stepper, and the header counts the deck against the table. Everyone else reads it.
 * `Modal` (the overlay every dialog uses) lives here too.
 */
import { useEffect, useRef, useState } from "react";
import { turnKey } from "../../shared/engine";
import { describeOrder } from "../../shared/nightOrder";
import { ROLE, ROLES, type RoleDef, type RoleId, type Team } from "../../shared/roles";
import { foundBy, foundByOnu, onuOf } from "../../shared/onu";
import { countWith, describeProfile, FACETS, facetValue, matches, selectedCount, toggle, type Selection } from "../../shared/traits";
import { teamShort, TEAMS } from "../app/teams";

import { useApp } from "../app/store";
import { CommandButton, ordinal } from "./bits";
import { IconArrowRight, IconMinus, IconPlus, IconSearch, IconSliders, IconX } from "./icons";
import { RoleDetail } from "../cards/RoleDetail";
import { RoleIcon } from "../cards/RoleIcon";
import { offered, useFullLibrary } from "../app/library";
import "../styles/gallery.css";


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

type Tab = "all" | Team | "deck";

export function CharacterGallery() {
  const { dialog, setDialog, view, ctx } = useApp();
  const deck = view?.settings.deck ?? [];
  const lobby = !!view && view.phase === "lobby";
  const edit = lobby && ctx.host;
  const asked = dialog?.kind === "roles" ? dialog.role : undefined;
  const [tab, setTab] = useState<Tab>("all");
  const [sel, setSel] = useState<Selection>({});
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<RoleId>(asked ?? ROLES[0].id);
  /** On a phone: whether the picked card's detail replaces the grid, and whether the filters are unfolded. */
  const [detail, setDetail] = useState(!!asked);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [full, setFull] = useFullLibrary();
  const grid = useRef<HTMLDivElement>(null);

  const inTab = (r: RoleDef) => tab === "all" || (tab === "deck" ? deck.includes(r.id) : r.team === tab);
  const hit = (r: RoleDef) => foundBy(r, q);
  // The cards this tab and search reach, before the facets: the primary set (plus the deck's cards) unless the full library is open.
  const reach = ROLES.filter(r => inTab(r) && hit(r));
  const pool = reach.filter(r => tab === "deck" || offered(r, deck, full) || foundByOnu(r.id, q)).map(r => r.id);
  const shown = pool.filter(id => matches(id, sel));
  const hiddenHits = tab === "deck" || full ? 0 : reach.filter(r => !offered(r, deck, false) && !foundByOnu(r.id, q) && matches(r.id, sel)).length;
  const main = shown.filter(id => ROLE[id].library === "primary" || deck.includes(id)), extra = shown.filter(id => !main.includes(id));
  const nOn = selectedCount(sel);
  const r = ROLE[picked];

  const need = (ctx.players ?? 0) + (view?.settings.centerCount ?? 0), have = deck.length, gap = need - have;
  const count = (id: RoleId) => deck.filter(x => x === id).length;
  const tabs: { id: Tab; label: string; n: number }[] = [
    { id: "all", label: "All", n: ROLES.filter(x => offered(x, deck, full)).length },
    ...TEAMS.map(t => ({ id: t as Tab, label: teamShort(t), n: ROLES.filter(x => x.team === t && offered(x, deck, full)).length })),
    ...(deck.length ? [{ id: "deck" as Tab, label: "In this deck", n: new Set(deck).size }] : []),
  ];
  // The order in force at this table (the game's, or the lobby's setting), stated beside the default.
  const turn = r ? turnKey(r.id) : undefined;
  const here = view ? describeOrder(deck, view.game?.order ?? view.settings.nightOrder) : null;
  const hereAt = here && turn ? here.order.indexOf(turn) : -1;
  const open = (id: RoleId) => { setPicked(id); setDetail(true); };
  const back = () => { setDetail(false); requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-role-card="${picked}"]`)?.focus()); };

  const card = (id: RoleId) => {
    const x = ROLE[id], n = count(id);
    return (
      <li key={id} className="gallery-item">
        <button type="button" data-role-card={id} className={`rolebook-card team-${x.team}${picked === id ? " is-on" : ""}${x.library === "extended" ? " is-extended" : ""}`} aria-pressed={picked === id} onClick={() => open(id)}>
          <RoleIcon role={id} form="card" width="100%" />
          {x.library === "extended" && <span className="rolebook-ext" aria-label="extended library">Extended</span>}
          {!edit && n > 0 && <span className="rolebook-in">×{n}<span className="sr-only"> in this room's deck</span></span>}
        </button>
        {onuOf(id) && <span className="gallery-onu"><span className="sr-only">One Night Ultimate Werewolf name: </span><span aria-hidden>ONU</span> {onuOf(id)!.name}</span>}
        {edit && <Stepper r={x} n={n} />}
      </li>
    );
  };

  return (
    <Modal onClose={() => setDialog(null)} className={`rolebook gallery${detail ? " is-detail" : ""}${filtersOpen ? " is-filtering" : ""}`} labelledBy="rolebook-title">
      <header className="modal-head gallery-head">
        <div className="eyebrow">{edit ? "Build the deck" : "Reference"}</div>
        <div className="gallery-title">
          <h2 id="rolebook-title">Character gallery</h2>
          {lobby && view && (
            <span className={`meter${gap === 0 ? " is-ok" : ""}`} aria-label={`The deck: ${have} of ${need} cards`} data-gallery-meter>
              <span className="meter-text"><b>{have}</b> / {need}</span>
              <span className="meter-bar"><span style={{ transform: `scaleX(${Math.min(1, have / Math.max(1, need))})` }} /></span>
              <span className={`small ${gap ? "warn-text" : "quiet"}`}>{gap > 0 ? `add ${gap}` : gap < 0 ? `take ${-gap} out` : "just right"}</span>
            </span>
          )}
        </div>
        <div className="filters gallery-tabs" role="tablist" aria-label="Team">
          {tabs.map(t => <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`filter${tab === t.id ? " is-on" : ""}${t.id !== "all" && t.id !== "deck" ? ` team-${t.id}` : ""}`} onClick={() => { setTab(t.id); setDetail(false); }}>{t.id !== "all" && t.id !== "deck" && <span className="team-pip" aria-hidden />}{t.label} <span className="filter-n">{t.n}</span></button>)}
        </div>
        <div className="gallery-tools">
          <label className="deck-search"><IconSearch size={15} /><input className="input" value={q} onChange={e => { setQ(e.target.value); setDetail(false); }} placeholder="Name, power or One Night role" aria-label="Search the characters" /></label>
          <button type="button" className={`btn btn-plain gallery-filter-toggle${nOn ? " has-on" : ""}`} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(!filtersOpen)}><IconSliders size={15} /> Filters{nOn ? ` · ${nOn}` : ""}</button>
          {tab !== "deck" && (
            <button type="button" className="btn btn-quiet library-toggle" aria-pressed={full} onClick={() => setFull(!full)} title="The primary set is the lean, tested core; the extended library holds every other card, all playable.">
              {full ? "Primary set only" : "Show full library"}
            </button>
          )}
        </div>
      </header>
      <div className="gallery-body">
        <aside className="gallery-facets" aria-label="Filter by what the card does">
          {FACETS.map(f => (
            <fieldset key={f.id} className="facet">
              <legend>{f.label}</legend>
              <div className="facet-chips">
                {f.values.map(v => {
                  const isOn = !!sel[f.id]?.includes(v.id), n = countWith(pool, sel, f.id, v.id);
                  return (
                    <button key={v.id} type="button" className={`chip-toggle${isOn ? " is-on" : ""}${n === 0 && !isOn ? " is-empty" : ""}`} aria-pressed={isOn} title={v.means} data-facet={`${f.id}:${v.id}`} onClick={() => { setSel(toggle(sel, f.id, v.id)); setDetail(false); }}>
                      {v.label}<span className="chip-n" aria-label={`${n} cards`}>{n}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ))}
          <div className="facet-foot">
            <button type="button" className="btn btn-quiet" disabled={!nOn} onClick={() => setSel({})}><IconX size={14} /> Clear filters</button>
            <button type="button" className="btn btn-primary gallery-facets-done" onClick={() => setFiltersOpen(false)}>Show {shown.length}</button>
          </div>
        </aside>
        <div className="gallery-main" ref={grid}>
          <p className="gallery-summary quiet small" role="status">
            {shown.length} {shown.length === 1 ? "character" : "characters"}{nOn ? <> match <ActiveFilters sel={sel} /></> : ""}
            {nOn > 0 && <button type="button" className="link-btn" onClick={() => setSel({})}>Clear</button>}
          </p>
          {shown.length === 0 && <p className="gallery-empty">No character does all of that{hiddenHits ? "" : " here"}. Try fewer filters{tab !== "all" ? " or another tab" : ""}.</p>}
          <ul className="rolebook-grid" aria-label="Characters">
            {main.map(card)}
            {extra.length > 0 && <li className="rolebook-ext-head" aria-hidden>Extended library <span>· every card here is playable; the primary set is the lean, tested core</span></li>}
            {extra.map(card)}
          </ul>
          {hiddenHits > 0 && (
            <p className="gallery-more"><button type="button" className="btn btn-plain" onClick={() => setFull(true)}>Show {hiddenHits} more from the extended library</button></p>
          )}
        </div>
        <article key={picked} className="rolebook-detail" aria-live="polite" aria-label={r ? `${r.name} in full` : undefined}>
          <button type="button" className="btn btn-quiet gallery-back" onClick={back}><IconArrowRight size={15} style={{ transform: "rotate(180deg)" }} /> All characters</button>
          {r && edit && <div className="gallery-detail-step"><Stepper r={r} n={count(r.id)} wide /></div>}
          {r && !edit && count(r.id) > 0 && <p className="quiet small">{count(r.id)} in this room's deck.</p>}
          <RoleDetail role={picked} atNight={hereAt >= 0 && <>At this table: <b>{ordinal(hereAt + 1)}</b> of {here!.order.length} turns{here!.isDefault ? "" : " (the host changed the night order)"}.</>} />
          <dl className="gallery-traits">
            {describeProfile(picked).map(t => <div key={t.facet.id}><dt>{t.facet.label}</dt><dd>{t.values.map(v => <span key={v} className="mini-tag">{v}</span>)}</dd></div>)}
          </dl>
        </article>
      </div>
    </Modal>
  );
}

/** The active filters as words: "Swaps · its own card · a Werewolf". */
function ActiveFilters({ sel }: { sel: Selection }) {
  const words = FACETS.flatMap(f => (sel[f.id] ?? []).length ? [(sel[f.id] ?? []).map(v => facetValue(f.id, v)?.label.toLowerCase()).join(" or ")] : []);
  return <b>{words.join(" · ")}</b>;
}

/** Add or take out a copy of a card: the host's stepper, under a card in the grid and in the detail pane. */
function Stepper({ r, n, wide }: { r: RoleDef; n: number; wide?: boolean }) {
  return (
    <div className={`stepper gallery-stepper${n ? " is-in" : ""}${wide ? " is-wide" : ""}`} role="group" aria-label={`${r.name}: ${n} in the deck`}>
      <CommandButton id="setup.removeRole" args={{ role: r.id }} variant="quiet" aria-label={`Take a ${r.name} out`} icon={<IconMinus size={14} />}><span className="sr-only">Remove</span></CommandButton>
      <span className="stepper-n">{wide ? <>{n} in the deck</> : n}</span>
      <CommandButton id="setup.addRole" args={{ role: r.id }} variant={wide && !n ? "primary" : "quiet"} aria-label={`Add a ${r.name}`} icon={<IconPlus size={14} />}>{wide ? (n ? "Add another" : "Add to deck") : <span className="sr-only">Add</span>}</CommandButton>
    </div>
  );
}
