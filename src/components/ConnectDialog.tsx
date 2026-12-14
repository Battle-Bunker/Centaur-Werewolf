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
  const connected = !!account?.connections.length;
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
        <p className="quiet">Let an AI assistant (Claude, ChatGPT, Claude Code, …) play for you. It connects to your account once, then acts at a table only after you grant it that table. You can cut off a grant or a whole connection at any time.</p>
      </header>
      <div className="connect-body">
        {view?.me && <SeatGrants />}
        {/* Someone already connected comes back for the list (and "Let it play here"): it goes first, setup folds away. */}
        {connected && <Connections list={account?.connections} />}
        {fresh ? <FreshKeyPanel fresh={fresh} url={mcpUrl} onDone={() => setFresh(null)} /> : (
          <Setup open={!connected}>
            <section className="connect-way">
              <h3><span className="way-n">1</span> Add this URL to your assistant</h3>
              <div className="url-row"><code className="mono">{mcpUrl}</code><Copy value={mcpUrl} label="Copy URL" /></div>
              <ClientSteps url={mcpUrl} />
            </section>
            <section className="connect-way">
              <h3><span className="way-n">2</span> Approve it on this site</h3>
              <p>Your assistant opens a Centaur Werewolf page, “An assistant wants to connect to your account” (sign in with Google there if asked). Check what it may do and press <b>Connect to my account</b>. You are sent back to the assistant, which is now connected. It cannot act at any table yet.</p>
            </section>
            <section className="connect-way">
              <h3><span className="way-n">3</span> Grant it a table</h3>
              <p>At a table, either press <b>Let it play here</b> next to your assistant below, or just ask it to join you:</p>
              <CodeBlock label="Say to your assistant" value={view?.code ? `Play Centaur Werewolf for me at table ${view.code}.` : "Play Centaur Werewolf for me at table ABCD."} />
              <p>If you have not granted it the table yet, it answers with a link: open it, choose what it may do there (see, play, talk, run the table) and for how long, and press <b>Grant for {view?.code ?? "the table"}</b>, then tell your assistant you approved. Each table needs its own grant; a new chat with the same assistant keeps it. You can revoke it here at any time.</p>
            </section>
            <details className="connect-way connect-key">
              <summary><h3><span className="way-n"><IconKey size={13} /></span> Or make a key, for a client that cannot sign in</h3></summary>
              <p>Only for MCP clients you configure yourself and that cannot do the sign-in above. The key is shown once; it still needs a grant per table (step 3).</p>
              <ScopePicker asked={SCOPE_ORDER} chosen={scopes} toggle={s => setOff(o => (o.includes(s) ? o.filter(x => x !== s) : [...o, s]))} legend="What it may do for your account" />
              <label className="field">
                <span className="field-label">Name it, so you recognise it later</span>
                <input className="input" value={label} maxLength={40} onChange={e => setLabel(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void create(); }} />
              </label>
              <button type="button" className="btn btn-primary" disabled={!label.trim() || !scopes.length || busy} onClick={() => void create()}><IconKey size={16} />{busy ? "Making a key…" : "Make a key"}</button>
            </details>
          </Setup>
        )}
        {!connected && <Connections list={account?.connections} />}
      </div>
    </Modal>
  );
}

/** The three setup steps: open for a first connection, folded once something is connected. */
function Setup({ open, children }: { open: boolean; children: React.ReactNode }) {
  if (open) return <>{children}</>;
  return (
    <details className="connect-setup">
      <summary><h3>Connect another assistant</h3></summary>
      {children}
    </details>
  );
}

type Client = "claude" | "chatgpt" | "code" | "other";
const CLIENTS: { id: Client; label: string }[] = [{ id: "claude", label: "Claude" }, { id: "chatgpt", label: "ChatGPT" }, { id: "code", label: "Claude Code" }, { id: "other", label: "Other" }];
/** Where the URL goes in each common assistant (menu names as of Dec 2026; they move now and then). */
function ClientSteps({ url }: { url: string }) {
  const [tab, setTab] = useState<Client>("claude");
  return (
    <>
      <div className="filters" role="tablist" aria-label="Your assistant">
        {CLIENTS.map(c => <button key={c.id} type="button" role="tab" aria-selected={tab === c.id} className={`filter${tab === c.id ? " is-on" : ""}`} onClick={() => setTab(c.id)}>{c.label}</button>)}
      </div>
      {tab === "claude" && <ol className="connect-steps">
        <li>On <b>claude.ai</b> or in the Claude desktop app: <b>Settings → Connectors → Add custom connector</b>.</li>
        <li>Name: <b>Centaur Werewolf</b>. URL: the one above. Leave the advanced settings empty. Press <b>Add</b>.</li>
        <li>Press <b>Connect</b> next to it. A Centaur Werewolf page opens: step 2.</li>
        <li>In a chat, switch the connector on (the tools menu under the message box). Once added, it also works in the Claude mobile app.</li>
      </ol>}
      {tab === "chatgpt" && <ol className="connect-steps">
        <li>ChatGPT needs <b>developer mode</b>: <b>Settings → Apps &amp; Connectors → Advanced settings → Developer mode</b>.</li>
        <li><b>Create</b> a connector: name <b>Centaur Werewolf</b>, the URL above, authentication <b>OAuth</b>. Create it, then connect: a Centaur Werewolf page opens (step 2).</li>
        <li>In a chat, pick it from the tools (+) menu.</li>
      </ol>}
      {tab === "code" && <>
        <CodeBlock label="Run in a terminal" value={`claude mcp add --transport http centaur-werewolf ${url}`} />
        <ol className="connect-steps">
          <li>Start <b>claude</b>, type <b>/mcp</b>, pick <b>centaur-werewolf</b> and choose <b>Authenticate</b>. Your browser opens a Centaur Werewolf page: step 2.</li>
        </ol>
      </>}
      {tab === "other" && <ol className="connect-steps">
        <li>Any MCP client that supports remote servers (Streamable HTTP) with OAuth sign-in: add a server with the URL above. It registers itself and sends you here to approve (step 2).</li>
        <li>Claude Desktop's config file does not take remote servers: use Claude's Connectors settings instead. A client that cannot sign in can use a key (below).</li>
      </ol>}
    </>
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
      <p className="quiet small">Then restart the client, and ask your assistant to play for you at your table: it answers with a link to grant it that table (step 3). claude.ai, the Claude apps and ChatGPT cannot use a key: add the URL there instead. MCP endpoint: <span className="mono">{url}</span></p>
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
  const { view } = useApp();
  const amHost = !!view?.me && view.players.some((p: { me: boolean; host: boolean }) => p.me && p.host);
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
              {view?.me && c.scopes.includes("grants:request") && !c.grants.some(g => g.room === view.code) && <GiveHere connection={c.id} label={c.label} host={amHost} code={view.code} />}
              <Revoke id="connect.revoke" args={{ connection: c.id }} label={c.label} words="Disconnect" />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Hands this table to a connected assistant at once (view, play, talk, and run it if you host), for 8 hours. */
function GiveHere({ connection, label, host, code }: { connection: string; label: string; host: boolean; code: string }) {
  const permissions = host ? ["view", "play", "chat", "host"] : ["view", "play", "chat"];
  const { can, run } = useCommand("grant.give", { connection, permissions, hours: 8 });
  return (
    <button type="button" className="btn btn-plain" disabled={!can.ok} title={can.ok ? `Let ${label} see, play and talk for you at ${code}${host ? ", and run the table" : ""}, for 8 hours. Then tell it to play at ${code}.` : can.reason}
      aria-label={`Let ${label} play for you at ${code}`} onClick={() => void run()}>
      Let it play here
    </button>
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
