/**
 * The page an assistant's sign-in sends a browser to (`#/connect/<request>`): who is asking, where it will send you
 * back, and what it may do for your ACCOUNT. No table is chosen here: an assistant acts at a table only with a grant
 * you approve for that table later (the grant page, src/components/GrantPage.tsx). Approving or refusing makes a secret
 * only this browser knows, answers through the registry, then hands the browser back to the server, which releases the
 * result to the assistant.
 */
import { useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import { ACCOUNT_SCOPES, SCOPE_ORDER, type AccountScope } from "../../shared/commands";
import { randomSecret, TOKEN } from "../app/session";
import { useApp } from "../app/store";
import { IconCheck, IconPlug, IconWarn, IconX } from "./icons";

export function ConnectPage({ request }: { request: string }) {
  const { exec, go } = useApp();
  const req = useQuery(api.rooms.connectRequest, { request, token: TOKEN });
  const [off, setOff] = useState<AccountScope[]>([]);
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<string | null>(null);

  const asked = (req?.asks ?? []) as AccountScope[];
  const chosen = asked.filter(s => !off.includes(s));

  const answer = async (kind: "approve" | "deny") => {
    if (!req || busy) return;
    setBusy(kind); setError(null);
    const completion = randomSecret();
    try {
      if (kind === "approve") await exec("connect.approve", { request, scopes: chosen, completion }, { quiet: true });
      else await exec("connect.deny", { request, completion }, { quiet: true });
      setLeaving(kind);
      location.href = `${req.completeUrl}?request=${encodeURIComponent(request)}&completion=${encodeURIComponent(completion)}`;
    } catch (e) {
      setError(e instanceof ConvexError ? String(e.data) : "That did not go through. Try again.");
      setBusy(null);
    }
  };

  if (req === undefined) return <Frame><div className="loading-deck" aria-hidden><span /><span /><span /></div><p className="quiet">Reading the request…</p></Frame>;
  if (req === null) return (
    <Frame>
      <div className="consent-icon is-bad"><IconX size={26} /></div>
      <h1>This request has expired</h1>
      <p className="quiet">Requests to connect last a few minutes. Start again from your assistant: it will send you back here.</p>
      <button type="button" className="btn btn-plain" onClick={() => go(null)}>Go to the front page</button>
    </Frame>
  );
  if (leaving || req.status !== "pending") return (
    <Frame>
      <div className="consent-icon"><IconCheck size={26} /></div>
      <h1>{leaving ? `Sending you back to ${req.redirectHost}…` : "This request has been answered"}</h1>
      <p className="quiet">{leaving === "deny" ? "You refused. Nothing was connected." : leaving ? "You approved. Your assistant can now finish connecting. It will ask you for a grant before it does anything at one of your tables." : "You can close this page."}</p>
    </Frame>
  );
  return (
    <Frame>
      <div className="consent-icon"><IconPlug size={26} /></div>
      <div className="eyebrow">Request to connect</div>
      <h1>An assistant wants to connect to your account</h1>
      <dl className="consent-facts">
        <div><dt>It calls itself</dt><dd><b>{req.client}</b><span className="quiet small">The name is chosen by the assistant itself and not checked.</span></dd></div>
        <div><dt>It will send you back to</dt><dd><b className="mono">{req.redirectHost}</b><span className="quiet small">If you do not recognise this, refuse.</span></dd></div>
      </dl>
      <ScopePicker asked={asked} chosen={chosen} toggle={s => setOff(o => (o.includes(s) ? o.filter(x => x !== s) : [...o, s]))} />
      <p className="quiet small">Connecting gives it no access to any table. To act at one, it must ask you for a grant to that table, and you choose there what it may do and for how long.</p>
      {error && <p className="form-error" role="alert"><IconWarn size={16} /> {error}</p>}
      <div className="consent-actions">
        <button type="button" className="btn btn-plain btn-lg" disabled={!!busy} onClick={() => void answer("deny")}>{busy === "deny" ? "Refusing…" : "Refuse"}</button>
        <button type="button" className="btn btn-primary btn-lg" disabled={!!busy || !chosen.length} onClick={() => void answer("approve")}>{busy === "approve" ? "Approving…" : "Connect to my account"}</button>
      </div>
      <p className="quiet small consent-foot">You can disconnect it at any time: Assistants, in the header.</p>
    </Frame>
  );
}

/** The account permissions: the ones asked for can be switched off; the rest are shown as not asked for. */
export function ScopePicker({ asked, chosen, toggle, legend = "What it may do for your account" }: { asked: readonly AccountScope[]; chosen: readonly AccountScope[]; toggle(s: AccountScope): void; legend?: string }) {
  return (
    <fieldset className="consent-group">
      <legend>{legend}</legend>
      <div className="grants grants-list">
        {SCOPE_ORDER.map(s => {
          const ok = asked.includes(s), on = chosen.includes(s);
          return (
            <button key={s} type="button" role="checkbox" aria-checked={on} disabled={!ok} className={`grant${on ? " is-on" : ""}`} onClick={() => toggle(s)} title={ok ? ACCOUNT_SCOPES[s].detail : "It did not ask for this."}>
              <span className="grant-head">{on ? <IconCheck size={16} /> : <span className="grant-box" aria-hidden />}<b>{ACCOUNT_SCOPES[s].label}</b></span>
              <span className="grant-detail">{ok ? ACCOUNT_SCOPES[s].detail : "It did not ask for this."}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export function Frame({ children }: { children: React.ReactNode }) {
  return <div className="consent-page" id="main"><div className="consent">{children}</div></div>;
}
