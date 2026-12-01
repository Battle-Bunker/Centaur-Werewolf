/**
 * Presets in the lobby: a compact control in the basic setup (where this setup came from, load one, save this one)
 * and a dialog for the rest (rename, duplicate, delete, share as text, import). Every action is a registry command
 * (`preset.*`); the lists come from the store's `presets` (convex/presets.ts `list`).
 */
import { useEffect, useRef, useState } from "react";
import { PRESET_LIMITS, type PresetSummary } from "../../shared/presets";
import { useApp, useCommand, type PresetList } from "../app/store";
import { CommandButton } from "./bits";
import { Modal } from "./RoleBook";
import { IconBookmark, IconCheck, IconCopy, IconMoon, IconShare, IconWarn, IconX } from "./icons";

type LoadResult = { loaded: string; dropped: string[]; notes: string[]; notice: string; deckProblem: string | null };
type Mine = PresetList["mine"][number];
type Built = PresetList["builtIn"][number];
const NIGHT_ORDER_NOTE = "Includes a custom night order: the night's actions run in an order set for this setup, not the usual one.";

/** "8 cards · for 5 players · 2 rules changed", from a preset's summary. */
export function summaryLine(s: PresetSummary): string {
  return [
    `${s.cards} card${s.cards === 1 ? "" : "s"}`,
    s.players !== null && s.players > 0 ? `for ${s.players} player${s.players === 1 ? "" : "s"}` : null,
    s.centre !== null ? `${s.centre} in the centre` : null,
    s.rulesChanged ? `${s.rulesChanged} rule${s.rulesChanged === 1 ? "" : "s"} changed` : "usual rules",
  ].filter(Boolean).join(" · ");
}
const NightOrderTag = () => <span className="preset-tag" title={NIGHT_ORDER_NOTE}><IconMoon size={11} /> custom night order</span>;

/** Loads a preset and keeps what the server said about it (what was left out, what the deck still needs). */
function useLoad() {
  const { exec, toast } = useApp();
  const [result, setResult] = useState<LoadResult | null>(null);
  const load = async (args: { preset: string } | { text: string }) => {
    try {
      const r = (await exec("preset.load", args)) as LoadResult;
      setResult(r.dropped.length || r.notes.length ? r : null);
      toast(r.dropped.length ? `Loaded “${r.loaded}”, with ${r.dropped.length} thing${r.dropped.length === 1 ? "" : "s"} left out.` : `Loaded “${r.loaded}”.`, "ok");
      return r;
    } catch { return null; /* the toast said why */ }
  };
  return { result, clear: () => setResult(null), load };
}

function Dropped({ result, onClose }: { result: LoadResult; onClose(): void }) {
  return (
    <div className="preset-dropped" role="status">
      <div className="preset-dropped-head"><IconWarn size={15} /><b>“{result.loaded}” loaded{result.dropped.length ? `, leaving out ${result.dropped.length === 1 ? "one thing" : `${result.dropped.length} things`}` : ""}</b><button type="button" className="icon-btn" onClick={onClose} aria-label="Dismiss"><IconX size={14} /></button></div>
      {result.dropped.length > 0 && <ul>{result.dropped.map((d, i) => <li key={i}>{d}</li>)}</ul>}
      {result.notes.map((n, i) => <p key={i} className="quiet small">{n}</p>)}
    </div>
  );
}

/** The basic setup's Presets section. */
export function PresetsControl() {
  const { view, ctx, presets, setDialog } = useApp();
  const v = view!;
  const loadCmd = useCommand("preset.load");
  const saveCmd = useCommand("preset.save");
  const { result, clear, load } = useLoad();
  const [saving, setSaving] = useState(false);
  const from = v.preset;
  const mine = presets?.mine ?? [], builtIn = presets?.builtIn ?? [];
  return (
    <section className="presets">
      <div className="section-head">
        <h2 className="section-title"><IconBookmark size={16} /> Presets</h2>
        <button type="button" className="btn btn-quiet" onClick={() => setDialog({ kind: "presets" })} title="Rename, duplicate, delete, share and import presets">Manage…</button>
      </div>
      <p className="preset-from" data-preset-status>
        {from ? <>
          <span className="quiet">Preset:</span> <b>{from.name}</b>
          {from.builtIn && <span className="preset-tag">built-in</span>}
          {from.modified && <span className="rule-changed" title="The setup has been changed since this preset was loaded.">modified</span>}
        </> : <span className="quiet">No preset: this setup was built by hand.</span>}
        {from?.nightOrder && <NightOrderTag />}
      </p>
      <div className="preset-actions">
        {ctx.host && (
          <select className="input preset-select" value="" disabled={!loadCmd.can.ok || !presets} title={loadCmd.can.ok ? loadCmd.def.tooltip : loadCmd.can.reason} aria-label="Load a preset" onChange={e => { const id = e.target.value; if (id) void load({ preset: id }); }}>
            <option value="">Load a preset…</option>
            <optgroup label="Built in">
              {builtIn.map(b => <option key={b.id} value={b.id}>{b.recommended ? `Recommended for ${v.players.length} players: ${b.name}` : `${b.name} (${b.forPlayers} players)`}</option>)}
            </optgroup>
            <optgroup label={`My presets${mine.length ? "" : " (none yet)"}`}>
              {mine.map(p => <option key={p.id} value={p.id}>{p.name}{p.summary.nightOrder ? " · custom night order" : ""}</option>)}
            </optgroup>
          </select>
        )}
        {!saving && <button type="button" className="btn btn-plain" disabled={!saveCmd.can.ok} title={saveCmd.can.ok ? saveCmd.def.tooltip : saveCmd.can.reason} data-command="preset.save" onClick={() => setSaving(true)}>Save current as…</button>}
        {!saving && from?.mine && from.modified && from.id && <CommandButton id="preset.save" args={{ name: from.name, replace: from.id }} variant="quiet" title={`Save the setup as it is now over “${from.name}”.`}>Update “{from.name}”</CommandButton>}
      </div>
      {saving && <SaveForm mine={mine} initial={from?.mine ? from.name : ""} onDone={() => setSaving(false)} />}
      {result && <Dropped result={result} onClose={clear} />}
      {!ctx.host && <p className="quiet small">The host loads presets. You can save this table's setup to your own.</p>}
    </section>
  );
}

/** Name the current setup and save it; a name already in use asks to save over that preset. */
function SaveForm({ mine, initial, onDone }: { mine: Mine[]; initial: string; onDone(): void }) {
  const { exec, toast } = useApp();
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const clean = name.replace(/\s+/g, " ").trim();
  const existing = mine.find(p => p.name.toLowerCase() === clean.toLowerCase());
  const full = !existing && mine.length >= PRESET_LIMITS.perOwner;
  const save = async () => {
    if (!clean || busy || full) return;
    setBusy(true);
    try {
      const r = (await exec("preset.save", { name: clean, ...(existing ? { replace: existing.id } : {}) })) as { name: string; replaced: boolean };
      toast(r.replaced ? `Saved over “${r.name}”.` : `Saved as “${r.name}”.`, "ok");
      onDone();
    } catch { /* the toast said why */ }
    setBusy(false);
  };
  return (
    <form className="preset-save" onSubmit={e => { e.preventDefault(); void save(); }}>
      <label className="field">
        <span className="field-label">Name this setup</span>
        <input className="input" autoFocus value={name} maxLength={PRESET_LIMITS.name} onChange={e => setName(e.target.value)} placeholder="e.g. Friday night, six players" aria-label="Preset name" onKeyDown={e => { if (e.key === "Escape") onDone(); }} />
      </label>
      <div className="row">
        <button type="submit" className={`btn ${existing ? "btn-secondary" : "btn-primary"}`} disabled={!clean || busy || full}>{existing ? `Save over “${existing.name}”` : "Save"}</button>
        <button type="button" className="btn btn-quiet" onClick={onDone}>Cancel</button>
      </div>
      <p className="quiet small">{full ? `You have ${mine.length} presets, the most one person can keep. Delete one first, or save over one by using its name.` : "Saves the deck in its order, the centre, the timers, every rule and the night order. A fixed play-test deal is not saved."}</p>
    </form>
  );
}

/** Text to share, with a copy button and a way to copy by hand when the browser refuses the clipboard. */
function ShareBox({ id, name }: { id: string; name: string }) {
  const { exec } = useApp();
  const [text, setText] = useState<{ code: string; json: string } | null>(null);
  const [form, setForm] = useState<"code" | "json">("code");
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { setText(null); setState("idle"); void exec("preset.export", { preset: id }).then(r => setText(r as { code: string; json: string }), () => setText(null)); }, [id, exec]);
  const select = () => { box.current?.focus(); box.current?.select(); };
  const copy = async () => {
    if (!text) return;
    try { await navigator.clipboard.writeText(text[form]); setState("copied"); }
    // Some pages (an embedded frame, an insecure address) may not use the clipboard: select the text for a manual copy.
    catch { select(); setState("manual"); }
  };
  return (
    <div className="preset-share" data-share={id}>
      <div className="preset-share-head">
        <b>Share “{name}”</b>
        <span className="segmented segmented-text" role="radiogroup" aria-label="Form">
          {(["code", "json"] as const).map(f => <button key={f} type="button" role="radio" aria-checked={form === f} className={`segment${form === f ? " is-on" : ""}`} onClick={() => { setForm(f); setState("idle"); }}>{f === "code" ? "Code" : "JSON"}</button>)}
        </span>
      </div>
      <textarea ref={box} className="input preset-text" readOnly rows={form === "code" ? 4 : 9} value={text ? text[form] : "…"} onFocus={e => e.currentTarget.select()} aria-label={`“${name}” as ${form === "code" ? "a code" : "JSON"}`} spellCheck={false} />
      <div className="row">
        <button type="button" className="btn btn-plain" disabled={!text} onClick={() => void copy()}>{state === "copied" ? <IconCheck size={15} /> : <IconCopy size={15} />}<span>{state === "copied" ? "Copied" : "Copy"}</span></button>
        <button type="button" className="btn btn-quiet" disabled={!text} onClick={select}>Select all</button>
        <span className="quiet small" role="status">{state === "manual" ? "This page may not copy for you: the text is selected, press Ctrl+C (⌘C on a Mac)." : "Send it to anyone; they import it under “Import a preset”."}</span>
      </div>
    </div>
  );
}

function ImportBox({ full }: { full: boolean }) {
  const { exec } = useApp();
  const can = useCommand("preset.import").can;
  const [text, setText] = useState("");
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    try {
      const r = (await exec("preset.import", { text: text.trim() }, { quiet: true })) as { name: string; newer: boolean };
      setSaid({ ok: true, text: `Added to your presets as “${r.name}”.${r.newer ? " It was saved by a newer version of the game: what this version does not know is left out when it is loaded." : ""}` });
      setText("");
    } catch (e) { setSaid({ ok: false, text: typeof (e as { data?: unknown }).data === "string" ? (e as { data: string }).data : "That did not go through. Try again." }); }
    setBusy(false);
  };
  return (
    <form className="preset-import" onSubmit={e => { e.preventDefault(); void go(); }}>
      <textarea className="input preset-text" rows={3} value={text} maxLength={PRESET_LIMITS.text} onChange={e => { setText(e.target.value); setSaid(null); }} placeholder="Paste a preset's code (cwp.…) or its JSON" aria-label="A preset's code or JSON" spellCheck={false} />
      <div className="row">
        <button type="submit" className="btn btn-plain" disabled={!text.trim() || busy || full || !can.ok} title={can.ok ? undefined : can.reason}>Import</button>
        {said && <span className={`small ${said.ok ? "preset-ok" : "preset-bad"}`} role="status">{said.text}</span>}
        {!said && full && <span className="quiet small">You have the most presets one person can keep. Delete one first.</span>}
      </div>
    </form>
  );
}

function MineRow({ p, host, sharing, onShare, onLoad }: { p: Mine; host: boolean; sharing: boolean; onShare(): void; onLoad(): void }) {
  const { exec } = useApp();
  const [name, setName] = useState<string | null>(null);
  const rename = async () => { const n = (name ?? "").replace(/\s+/g, " ").trim(); if (n && n !== p.name) await exec("preset.rename", { preset: p.id, name: n }).catch(() => null); setName(null); };
  return (
    <li className={`preset-row${sharing ? " is-on" : ""}`} data-preset={p.name}>
      <div className="preset-row-main">
        {name === null ? <b>{p.name}</b> : (
          <form className="preset-rename" onSubmit={e => { e.preventDefault(); void rename(); }}>
            <input className="input" autoFocus value={name} maxLength={PRESET_LIMITS.name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === "Escape") setName(null); }} aria-label={`New name for ${p.name}`} />
            <button type="submit" className="btn btn-plain">Rename</button>
          </form>
        )}
        <span className="quiet small">{summaryLine(p.summary)}{p.summary.nightOrder && <NightOrderTag />}</span>
      </div>
      <div className="preset-row-actions">
        {host && <button type="button" className="btn btn-plain" onClick={onLoad}>Load</button>}
        <button type="button" className="btn btn-quiet" onClick={() => setName(name === null ? p.name : null)}>Rename</button>
        <CommandButton id="preset.duplicate" args={{ preset: p.id }} variant="quiet">Duplicate</CommandButton>
        <button type="button" className="btn btn-quiet" aria-pressed={sharing} onClick={onShare}><IconShare size={14} /><span>Share</span></button>
        <CommandButton id="preset.delete" args={{ preset: p.id }} variant="quiet">Delete</CommandButton>
      </div>
    </li>
  );
}

function BuiltRow({ b, host, sharing, onShare, onLoad }: { b: Built; host: boolean; sharing: boolean; onShare(): void; onLoad(): void }) {
  return (
    <li className={`preset-row${sharing ? " is-on" : ""}`} data-preset={b.id}>
      <div className="preset-row-main">
        <b>{b.name}{b.recommended && <span className="preset-tag is-rec">recommended for this table</span>}</b>
        <span className="quiet small">{b.about}</span>
        <span className="quiet small">{summaryLine(b.summary)}</span>
      </div>
      <div className="preset-row-actions">
        {host && <button type="button" className="btn btn-plain" onClick={onLoad}>Load</button>}
        <CommandButton id="preset.duplicate" args={{ preset: b.id }} variant="quiet" title="Copy it to your presets, where you can change it.">Copy to mine</CommandButton>
        <button type="button" className="btn btn-quiet" aria-pressed={sharing} onClick={onShare}><IconShare size={14} /><span>Share</span></button>
      </div>
    </li>
  );
}

/** Everything else about presets: the two lists, sharing and importing. */
export function PresetsDialog() {
  const { setDialog, presets, ctx, view } = useApp();
  const { result, clear, load } = useLoad();
  const [share, setShare] = useState<string | null>(null);
  const mine = presets?.mine ?? [], builtIn = presets?.builtIn ?? [];
  const canLoad = ctx.host && ctx.phase === "lobby";
  const shared = [...mine, ...builtIn].find(p => p.id === share);
  const pick = async (id: string) => { const r = await load({ preset: id }); if (r && !r.dropped.length && !r.notes.length) setDialog(null); };
  return (
    <Modal onClose={() => setDialog(null)} className="presets-dialog" labelledBy="presets-title">
      <header className="modal-head">
        <div className="eyebrow"><IconBookmark size={14} /> Room {view?.code}</div>
        <h2 id="presets-title">Presets</h2>
        <p className="quiet">A preset is a whole setup: the deck in its order, the centre cards, the timers, every rule and the night order. Loading one replaces the table's setup; a fixed play-test deal is never part of one.</p>
      </header>
      <div className="presets-body">
        {result && <Dropped result={result} onClose={clear} />}
        <section>
          <h3>My presets <span className="count">{mine.length} of {presets?.limit ?? PRESET_LIMITS.perOwner}</span></h3>
          {mine.length ? <ul className="preset-list">{mine.map(p => <MineRow key={p.id} p={p} host={canLoad} sharing={share === p.id} onShare={() => setShare(share === p.id ? null : p.id)} onLoad={() => void pick(p.id)} />)}</ul>
            : <p className="quiet">None yet. Set the table up as you like it, then “Save current as…” in the lobby.</p>}
          <p className="quiet small">Yours alone: kept with your account, at every table you sit at, and not shown to anyone else.</p>
        </section>
        {shared && share && <ShareBox id={share} name={shared.name} />}
        <section>
          <h3>Built in</h3>
          <ul className="preset-list">{builtIn.map(b => <BuiltRow key={b.id} b={b} host={canLoad} sharing={share === b.id} onShare={() => setShare(share === b.id ? null : b.id)} onLoad={() => void pick(b.id)} />)}</ul>
          <p className="quiet small">The research's leading decks with their recommended rules. They cannot be changed (copy one to change it), and loading one leaves your timers as they are.</p>
        </section>
        <section>
          <h3>Import a preset</h3>
          <ImportBox full={mine.length >= (presets?.limit ?? PRESET_LIMITS.perOwner)} />
        </section>
      </div>
    </Modal>
  );
}
