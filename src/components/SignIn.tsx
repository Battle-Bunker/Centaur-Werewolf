/**
 * Signing in. Nobody sits at a table without a Google account: this screen stands in for every page until someone is
 * signed in, and the header's account control signs them out. The server enforces it (convex/commands.ts,
 * convex/rooms.ts); this is only the way in.
 */
import { useEffect, useRef, useState } from "react";
import { useAccount } from "../app/account";
import type { Route } from "../app/session";
import { useApp } from "../app/store";
import { Avatar, CommandButton } from "./bits";
import { IconBook, IconUser, IconWarn } from "./icons";

export function SignIn({ route }: { route: Route }) {
  const account = useAccount();
  const [busy, setBusy] = useState(false);
  const go = () => { setBusy(true); void account.signIn().finally(() => setBusy(false)); };
  const why = route.kind === "room" ? <>You are invited to room <b className="mono">{route.code}</b>. Sign in and you will land at that table.</>
    : route.kind === "connect" ? <>An assistant is asking to connect to your seat. Sign in first: only you can approve it.</>
    : <>Every seat belongs to a signed-in player. You sit under your Google first name and picture; nothing else is asked, and you can change the name at a table if you like. Your email address is never shown to anyone.</>;
  return (
    <div className="center-note" id="main">
      <div className="center-note-card sign-in">
        <div className="eyebrow">Sign in</div>
        <h2>Sign in to take a seat</h2>
        <p className="quiet">{why}</p>
        {account.google === false ? (
          <div className="sign-in-unset" role="alert">
            <p><IconWarn size={16} /> <b>Sign-in is not configured on this server.</b></p>
            <p className="small">Nobody can sit down until its owner adds the Google sign-in settings (<span className="mono">GOOGLE_CLIENT_ID</span>, <span className="mono">GOOGLE_CLIENT_SECRET</span> and <span className="mono">BETTER_AUTH_SECRET</span>) to the Convex deployment. The steps are in <span className="mono">docs/auth.md</span>.</p>
          </div>
        ) : (
          <button type="button" className="btn btn-primary btn-lg" disabled={busy} onClick={go}><IconUser /> {busy ? "Going to Google…" : "Continue with Google"}</button>
        )}
        {account.error && <p className="form-error" role="alert"><IconWarn size={16} /> {account.error}</p>}
        {account.devBypass && (
          <div className="sign-in-dev">
            <button type="button" className="btn btn-plain" onClick={account.devSignIn}>Continue as a development user</button>
            <span className="quiet small">This backend allows it (<span className="mono">AUTH_DEV_BYPASS</span>): a local development server only.</span>
          </div>
        )}
        <div className="sign-in-foot"><CommandButton id="ui.showRoles" variant="quiet" icon={<IconBook />}>Browse the cards</CommandButton></div>
      </div>
    </div>
  );
}

/** The header's account control: who is signed in, and the way out. */
export function AccountMenu() {
  const account = useAccount();
  const { view, openPalette } = useApp();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    addEventListener("pointerdown", away); addEventListener("keydown", esc);
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", esc); };
  }, [open]);
  if (account.state !== "in") return null;
  const name = account.name ?? (account.dev ? "Development user" : "Signed in");
  return (
    <div className="account" ref={box}>
      <button type="button" className="account-button" aria-haspopup="menu" aria-expanded={open} aria-label={`Account: ${name}`} title={`Signed in as ${name}`} onClick={() => setOpen(o => !o)}>
        <Avatar name={name} size="sm" image={account.image} />
      </button>
      {open && (
        <div className="account-menu" role="menu">
          <div className="account-who">
            <b>{name}</b>
            {account.email && <span className="quiet small">{account.email}</span>}
            {account.dev && <span className="quiet small">Not a Google account: this server allows development users.</span>}
            {view?.me && <span className="quiet small">At this table you are <b>{view.me.name}</b>.</span>}
          </div>
          {view?.me && view.phase === "lobby" && <button type="button" role="menuitem" className="btn btn-quiet btn-block" onClick={() => { setOpen(false); openPalette({ page: "room.rename" }); }}>Change name at this table</button>}
          <button type="button" role="menuitem" className="btn btn-plain btn-block" onClick={() => void account.signOut()}>Sign out</button>
          <span className="quiet small account-note">Your seats stay yours: sign in again to come back to them.</span>
        </div>
      )}
    </div>
  );
}
