/**
 * Connecting an AI assistant over MCP. An assistant connects to the person's ACCOUNT: by signing in from the
 * assistant's side (a connector URL; the person approves on the Connect page), or with a key made here and shown once.
 * It acts at a table only with a grant the person approves for that table (the grant page). This dialog lists the
 * account's connections and the grants each holds, and revokes either; in a room it shows this seat's grants first.
 */
import { useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "../../convex/_generated/api";
import { ACCOUNT_SCOPES, SCOPE_ORDER, type AccountScope } from "../../shared/commands";
import { TOKEN } from "../app/session";
import { useApp, useCommand, type FreshKey } from "../app/store";
import { ScopePicker } from "./ConnectPage";
import { permissionsWords } from "./GrantPage";
import { Modal } from "./RoleBook";
import { IconCheck, IconCopy, IconKey, IconLink, IconPlug, IconWarn } from "./icons";

function ago(t: number | null) {
  if (!t) return "never used";
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "used just now";
  if (s < 3600) return `used ${Math.round(s / 60)} min ago`;
  if (s < 86400) return `used ${Math.round(s / 3600)} h ago`;
  return `used ${Math.round(s / 86400)} d ago`;
}
const until = (t: number) => `until ${new Date(t).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })}`;

export function Copy({ value, label = "Copy" }: { value: string; label?: string }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 1600); return () => clearTimeout(t); }, [done]);
  return (
    <button type="button" className={`btn btn-quiet copy${done ? " is-done" : ""}`} onClick={() => void navigator.clipboard?.writeText(value).then(() => setDone(true), () => setDone(false))} aria-label={`${label}: copy to clipboard`}>
      {done ? <IconCheck size={15} /> : <IconCopy size={15} />}<span>{done ? "Copied" : label}</span>
    </button>
  );
}

export function CodeBlock({ value, label }: { value: string; label: string }) {
  return (
    <div className="codeblock">
      <div className="codeblock-head"><span>{label}</span><Copy value={value} /></div>
      <pre tabIndex={0}><code>{value}</code></pre>
    </div>
  );
}

export function ConnectDialog() {
  const { dialog, setDialog, view, exec } = useApp();
  const account = useQuery(api.grants.mine, { token: TOKEN });
  const [fresh, setFresh] = useState<FreshKey | null>(dialog?.kind === "connect" ? dialog.fresh ?? null : null);
  const [off, setOff] = useState<AccountScope[]>([]);
  const [label, setLabel] = useState("My assistant");
  const [busy, setBusy] = useState(false);
  const scopes = SCOPE_ORDER.filter(s => !off.includes(s));
  const mcpUrl = account?.mcpUrl ?? view?.mcpUrl ?? "";
  const create = async () => {
    if (!label.trim() || !scopes.length || busy) return;
    setBusy(true);
    try {
      const r = await exec("connect.createKey", { scopes, label: label.trim() }) as { key: string };
      setFresh({ key: r.key, scopes, label: label.trim() });
    } catch { /* toast shown */ }
    setBusy(false);
  };
  return (
    <Modal onClose={() => setDialog(null)} className="connect" labelledBy="connect-title">
      <header className="modal-head">
        <div className="eyebrow"><IconPlug size={14} /> Your account{view?.me ? ` · at ${view.code} as ${view.me.name}` : ""}</div>
        <h2 id="connect-title">Connect an assistant</h2>
        <p className="quiet">An assistant connects to your account. It acts at a table only after you grant it that table: it asks, you open the link it gives you, and choose what it may do there and for how long. You can cut off a grant or a whole connection at any time.</p>
      </header>
      <div className="connect-body">
        {view?.me && <SeatGrants />}
        {fresh ? <FreshKeyPanel fresh={fresh} url={mcpUrl} onDone={() => setFresh(null)} /> : (
          <>
            <section className="connect-way">
              <h3><span className="way-n">1</span> If your assistant can add a connector by URL</h3>
              <p>In Claude (or another app that supports MCP sign-in), add a custom connector with this URL. You will be sent here to choose what it may do for your account. No key needed.</p>
              <div className="url-row"><code className="mono">{mcpUrl}</code><Copy value={mcpUrl} label="Copy URL" /></div>
            </section>
            <section className="connect-way">
              <h3><span className="way-n">2</span> Or make a key</h3>
              <p>For Claude Code and other MCP clients you configure yourself. The key is shown once.</p>
              <ScopePicker asked={SCOPE_ORDER} chosen={scopes} toggle={s => setOff(o => (o.includes(s) ? o.filter(x => x !== s) : [...o, s]))} legend="What it may do for your account" />
              <label className="field">
                <span className="field-label">Name it, so you recognise it later</span>
                <input className="input" value={label} maxLength={40} onChange={e => setLabel(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void create(); }} />
              </label>
              <button type="button" className="btn btn-primary" disabled={!label.trim() || !scopes.length || busy} onClick={() => void create()}><IconKey size={16} />{busy ? "Making a key…" : "Make a key"}</button>
            </section>
          </>
        )}
        <Connections list={account?.connections} />
      </div>
    </Modal>
  );
}

function FreshKeyPanel({ fresh, url, onDone }: { fresh: FreshKey; url: string; onDone(): void }) {
  const [tab, setTab] = useState<"cc" | "json">("cc");
  const cc = `claude mcp add --transport http centaur-werewolf ${url} --header "Authorization: Bearer ${fresh.key}"`;
  const json = JSON.stringify({ mcpServers: { "centaur-werewolf": { type: "http", url, headers: { Authorization: `Bearer ${fresh.key}` } } } }, null, 2);
  return (
    <section className="fresh">
      <div className="fresh-head"><IconCheck size={18} /><div><b>Key made for “{fresh.label}”</b><span className="quiet">{fresh.scopes.map(s => ACCOUNT_SCOPES[s].label).join(" · ")}</span></div></div>
      <div className="fresh-warn"><IconWarn size={16} /> This is the only time the key is shown. Treat it like a password: anyone with it can do these things for your account, and ask you for grants to your tables.</div>
      <div className="url-row key-row"><code className="mono">{fresh.key}</code><Copy value={fresh.key} label="Copy key" /></div>
      <div className="filters" role="tablist" aria-label="Instructions for">
        <button type="button" role="tab" aria-selected={tab === "cc"} className={`filter${tab === "cc" ? " is-on" : ""}`} onClick={() => setTab("cc")}>Claude Code</button>
        <button type="button" role="tab" aria-selected={tab === "json"} className={`filter${tab === "json" ? " is-on" : ""}`} onClick={() => setTab("json")}>Other MCP clients</button>
      </div>
      {tab === "cc" ? <CodeBlock label="Run in a terminal" value={cc} /> : <CodeBlock label="Add to your client's MCP configuration" value={json} />}
      <p className="quiet small">Then ask your assistant to join you at a table: it will ask you for a grant. MCP endpoint: <span className="mono">{url}</span></p>
      <button type="button" className="btn btn-plain" onClick={onDone}>Done, I have saved it</button>
    </section>
  );
}

/** This seat's grants: who may act here as you, and what they may do. */
function SeatGrants() {
  const { view } = useApp();
  const list = view!.connections;
  return (
    <section className="connections">
      <h3>Acting for you at {view!.code} {list.length > 0 && <span className="count">{list.length}</span>}</h3>
      {!list.length ? <p className="quiet small">No assistant has a grant to this table. A connected assistant asks for one when it needs it.</p> : (
        <ul>
          {list.map(g => (
            <li key={g.id} className="conn">
              <span className="conn-icon"><IconPlug size={16} /></span>
              <div className="conn-text"><b>{g.label}</b><span className="quiet small">{permissionsWords(g.permissions)} · {until(g.expiresAt)} · {ago(g.lastUsedAt)}</span></div>
              <Revoke id="grant.revoke" args={{ grant: g.id }} label={g.label} words="Revoke" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Connection = { id: string; label: string; kind: "key" | "oauth"; scopes: string[]; lastUsedAt: number | null; grants: { id: string; room: string; permissions: string[]; expiresAt: number }[] };
function Connections({ list }: { list: Connection[] | undefined }) {
  return (
    <section className="connections">
      <h3>Connected to your account {!!list?.length && <span className="count">{list.length}</span>}</h3>
      {list === undefined ? <p className="quiet small">Loading…</p> : !list.length ? <p className="quiet small">Nothing is connected. Assistants you connect appear here, and you can disconnect them at any time.</p> : (
        <ul>
          {list.map(c => (
            <li key={c.id} className="conn">
              <span className="conn-icon">{c.kind === "oauth" ? <IconLink size={16} /> : <IconKey size={16} />}</span>
              <div className="conn-text">
                <b>{c.label}</b>
                <span className="quiet small">{c.kind === "oauth" ? "signed in" : "key"} · {ago(c.lastUsedAt)} · {c.scopes.map(s => ACCOUNT_SCOPES[s as AccountScope]?.label ?? s).join(", ")}</span>
                {c.grants.length > 0 && <span className="quiet small">Grants: {c.grants.map(g => `${g.room} (${permissionsWords(g.permissions)})`).join("; ")}</span>}
              </div>
              <Revoke id="connect.revoke" args={{ connection: c.id }} label={c.label} words="Disconnect" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Revoke({ id, args, label, words }: { id: "grant.revoke" | "connect.revoke"; args: Record<string, unknown>; label: string; words: string }) {
  const { can, run, def } = useCommand(id, args);
  const [armed, setArmed] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 5000); return () => clearTimeout(t); }, [armed]);
  return (
    <button type="button" className={`btn ${armed ? "btn-danger" : "btn-quiet"}`} disabled={!can.ok} title={can.ok ? def.tooltip : can.reason} aria-label={armed ? `Click again: ${words.toLowerCase()} ${label}` : `${words} ${label}`}
      onClick={() => { if (!armed) setArmed(true); else { setArmed(false); void run(); } }}>
      {armed ? `Click again to ${words.toLowerCase()}` : words}
    </button>
  );
}
