/**
 * The page an assistant's grant request sends the person to (`#/grant/<request>`): an assistant already connected to
 * their account asks to act at ONE table. They choose which room permissions to hand over (never more than it asked
 * for; "host" only if they host the table) and for how long, then approve or refuse. The assistant collects the grant
 * code itself (grant_await): nothing is handed back through this browser. Only the account the assistant is connected
 * to can answer (convex/grants.ts).
 */
import { useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import { GRANT_HOURS, GRANT_HOURS_DEFAULT, PERMISSION_ORDER, ROOM_PERMISSIONS, type RoomPermission } from "../../shared/commands";
import { TOKEN } from "../app/session";
import { useApp } from "../app/store";
import { Frame } from "./ConnectPage";
import { IconCheck, IconPlug, IconWarn, IconX } from "./icons";

const PHASE: Record<string, string> = { lobby: "lobby", night: "night", day: "day", vote: "vote", ended: "game over" };
export const hoursWords = (h: number) => (h < 24 ? `${h} hour${h > 1 ? "s" : ""}` : h % 24 === 0 ? `${h / 24} day${h > 24 ? "s" : ""}` : `${h} hours`);
export const permissionsWords = (ps: readonly string[]) => ps.map(p => ROOM_PERMISSIONS[p as RoomPermission]?.label ?? p).join(", ");

export function GrantPage({ request }: { request: string }) {
  const { exec, go } = useApp();
  const req = useQuery(api.grants.requestInfo, { request, token: TOKEN });
  const [off, setOff] = useState<RoomPermission[]>([]);
  const [hours, setHours] = useState<number>(GRANT_HOURS_DEFAULT);
  const [busy, setBusy] = useState<"approve" | "deny" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (req === undefined) return <Frame><div className="loading-deck" aria-hidden><span /><span /><span /></div><p className="quiet">Reading the request…</p></Frame>;
  if (req === null) return (
    <Frame>
      <div className="consent-icon is-bad"><IconX size={26} /></div>
      <h1>This request has expired</h1>
      <p className="quiet">Requests for a grant last ten minutes. Ask your assistant to ask again.</p>
      <button type="button" className="btn btn-plain" onClick={() => go(null)}>Go to the front page</button>
    </Frame>
  );
  if (req.wrongAccount) return (
    <Frame>
      <div className="consent-icon is-bad"><IconWarn size={26} /></div>
      <h1>This request is for another account</h1>
      <p className="quiet">The assistant that asked is connected to a different account than the one you are signed in with. Only that account can answer it. If you did not expect this, ignore it.</p>
      <button type="button" className="btn btn-plain" onClick={() => go(null)}>Go to the front page</button>
    </Frame>
  );
  if (req.status !== "pending") return (
    <Frame>
      <div className="consent-icon"><IconCheck size={26} /></div>
      <h1>{req.status === "denied" ? "You refused this request" : "Granted"}</h1>
      <p className="quiet">{req.status === "denied" ? "The assistant was told. It can do nothing at this table."
        : <>“{req.client}” may now act at table <b className="mono">{req.room}</b> as you: {permissionsWords(req.granted?.permissions ?? [])}, until {new Date(req.granted?.expiresAt ?? 0).toLocaleString()}. It picks the grant up by itself; you can go back to it. You can revoke it at any time from that table (Connect assistant, in the header).</>}</p>
      <button type="button" className="btn btn-plain" onClick={() => go(req.room)}>Open table {req.room}</button>
    </Frame>
  );

  const host = !!req.seat?.host;
  const asked = req.asked as RoomPermission[];
  const allowed = (p: RoomPermission) => asked.includes(p) && (p !== "host" || host);
  const chosen = PERMISSION_ORDER.filter(p => allowed(p) && (p === "view" || !off.includes(p)));
  const run = async (kind: "approve" | "deny" | "join") => {
    if (busy) return;
    setBusy(kind); setError(null);
    try {
      if (kind === "approve") await exec("grant.approve", { request, permissions: chosen, hours }, { code: req.room, quiet: true });
      else if (kind === "deny") await exec("grant.deny", { request }, { quiet: true });
      else await exec("room.join", { code: req.room }, { stay: true, quiet: true });
    } catch (e) {
      setError(e instanceof ConvexError ? String(e.data) : "That did not go through. Try again.");
    }
    setBusy(null);
  };

  return (
    <Frame>
      <div className="consent-icon"><IconPlug size={26} /></div>
      <div className="eyebrow">Request for a grant</div>
      <h1>An assistant asks to act at table {req.room}</h1>
      <dl className="consent-facts">
        <div><dt>Which assistant</dt><dd><b>{req.client}</b><span className="quiet small">Connected to your account {req.kind === "oauth" ? "by signing in" : "with a key"}. The name is the assistant's own.</span></dd></div>
        <div><dt>Which table</dt><dd><b className="mono">{req.room}</b><span className="quiet small">{req.seat ? <>You sit there as <b>{req.seat.name}</b>{host ? " (host)" : ""} · {PHASE[req.phase] ?? req.phase}</> : "You do not sit at this table."}</span></dd></div>
        {req.reason && <div><dt>It says</dt><dd><span className="untrusted">“{req.reason}”</span><span className="quiet small">The assistant's own words, not checked.</span></dd></div>}
      </dl>
      {!req.connectionLive ? <p className="form-error" role="alert"><IconWarn size={16} /> That assistant is no longer connected to your account.</p>
        : !req.seat ? (
          <div className="consent-empty">
            <p><b>You are not at table {req.room}.</b> A grant lets an assistant act as you at a table, so you need a seat there first.</p>
            <div className="row"><button type="button" className="btn btn-primary" disabled={!!busy} onClick={() => void run("join")}>{busy === "join" ? "Joining…" : `Join ${req.room}`}</button></div>
          </div>
        ) : (
          <>
            <fieldset className="consent-group">
              <legend>What it may do there, as you</legend>
              <div className="grants grants-list">
                {PERMISSION_ORDER.map(p => {
                  const ok = allowed(p), on = chosen.includes(p), locked = p === "view";
                  const why = !asked.includes(p) ? "It did not ask for this." : p === "host" && !host ? "Only the host can hand over the table." : "";
                  return (
                    <button key={p} type="button" role="checkbox" aria-checked={on} disabled={!ok || locked} className={`grant${on ? " is-on" : ""}`} title={ok ? ROOM_PERMISSIONS[p].detail : why}
                      onClick={() => setOff(o => (o.includes(p) ? o.filter(x => x !== p) : [...o, p]))}>
                      <span className="grant-head">{on ? <IconCheck size={16} /> : <span className="grant-box" aria-hidden />}<b>{ROOM_PERMISSIONS[p].label}</b></span>
                      <span className="grant-detail">{ok ? ROOM_PERMISSIONS[p].detail : why}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <fieldset className="consent-group">
              <legend>For how long</legend>
              <div className="filters" role="radiogroup" aria-label="For how long">
                {GRANT_HOURS.map(h => <button key={h} type="button" role="radio" aria-checked={hours === h} className={`filter${hours === h ? " is-on" : ""}`} onClick={() => setHours(h)}>{hoursWords(h)}</button>)}
              </div>
            </fieldset>
            {error && <p className="form-error" role="alert"><IconWarn size={16} /> {error}</p>}
            <div className="consent-actions">
              <button type="button" className="btn btn-plain btn-lg" disabled={!!busy} onClick={() => void run("deny")}>{busy === "deny" ? "Refusing…" : "Refuse"}</button>
              <button type="button" className="btn btn-primary btn-lg" disabled={!!busy} onClick={() => void run("approve")}>{busy === "approve" ? "Granting…" : `Grant for ${req.room}`}</button>
            </div>
            <p className="quiet small consent-foot">It works only at table {req.room}, only through this assistant's connection, and stops when it expires, when you revoke it, or when you leave the table.</p>
          </>
        )}
      {error && !req.seat && <p className="form-error" role="alert"><IconWarn size={16} /> {error}</p>}
    </Frame>
  );
}
