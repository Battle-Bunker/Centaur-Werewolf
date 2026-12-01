/**
 * Who is using this browser. A person signs in with Google (src/app/userAuthClient.ts); the Convex client then
 * carries their identity, and the server decides everything from that (convex/identity.ts). Nothing here grants
 * anything: a browser that pretended to be signed in would only be refused by the server.
 *
 * On a development backend that allows it (the server says so in `identity.status`), "sign in as a development user"
 * keeps a random id in localStorage instead (`cw.token`), which the server accepts only there.
 */
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import { devIdentity, legacyPresets, TOKEN } from "./session";
import { authClient } from "./userAuthClient";

export interface Account {
  /** loading: not known yet. out: nobody is signed in. in: the server will recognise this browser's calls. */
  state: "loading" | "out" | "in";
  name: string | null;
  image: string | null;
  /** The person's own email, for their own account menu only. The server never gives it to anyone else. */
  email: string | null;
  /** Signed in as a development user rather than with Google. */
  dev: boolean;
  /** Whether this server has Google sign-in set up, and whether it allows development users. null: not known yet. */
  google: boolean | null;
  devBypass: boolean;
  /** A sign-in that came back from Google with an error. */
  error: string | null;
  /** Off to Google; the browser comes back to the page it left (an invite or a request to connect included). */
  signIn(): Promise<void>;
  devSignIn(): void;
  signOut(): Promise<void>;
}

// Read once, as the page loads: a one-time token means a sign-in is being completed; an error means one failed.
const arrived = new URLSearchParams(location.search);
const returning = arrived.has("ott");
const returnError = arrived.get("error");

const Ctx = createContext<Account | null>(null);
export const useAccount = () => useContext(Ctx)!;

export function AccountProvider({ children }: { children: ReactNode }) {
  const status = useQuery(api.identity.status);
  const convexAuth = useConvexAuth();
  const session = authClient.useSession();
  const dev = !!status?.devBypass && !!TOKEN;
  // Back from Google: the session is being exchanged. Wait for it (briefly) rather than flash the sign-in screen.
  const [settling, setSettling] = useState(returning);
  useEffect(() => { if (!settling) return; const t = setTimeout(() => setSettling(false), 12_000); return () => clearTimeout(t); }, [settling]);
  const state: Account["state"] = status === undefined ? "loading" : dev ? "in" : convexAuth.isAuthenticated ? "in" : convexAuth.isLoading || settling ? "loading" : "out";
  const [error, setError] = useState<string | null>(returnError ? "Google sign-in did not complete. Try again." : null);

  // Once signed in: presets this browser saved before accounts become this person's, and the old token is forgotten.
  const claim = useMutation(api.presets.claimLegacy);
  useEffect(() => {
    const legacy = state === "in" ? legacyPresets.token() : null;
    if (legacy) void claim({ legacy, ...(dev ? { token: legacy } : {}) }).then(() => legacyPresets.done(!dev), () => {});
  }, [state, dev, claim]);

  const signIn = useCallback(async () => {
    setError(null);
    const here = `${location.origin}${location.pathname}${location.hash}`;
    const r = await authClient.signIn.social({ provider: "google", callbackURL: here, errorCallbackURL: here });
    if (r.error) setError(r.error.message || "Sign-in could not start. Try again.");
  }, []);
  const devSignIn = useCallback(() => { devIdentity.make(); location.reload(); }, []);
  const signOut = useCallback(async () => {
    if (dev) devIdentity.clear(); else await authClient.signOut().catch(() => {});
    location.reload();
  }, [dev]);

  const user = session.data?.user;
  const account = useMemo<Account>(() => ({
    state, dev, google: status?.google ?? null, devBypass: !!status?.devBypass, error,
    name: dev ? null : user?.name ?? null, image: dev ? null : user?.image ?? null, email: dev ? null : user?.email ?? null,
    signIn, devSignIn, signOut,
  }), [state, dev, status?.google, status?.devBypass, error, user?.name, user?.image, user?.email, signIn, devSignIn, signOut]);
  return <Ctx.Provider value={account}>{children}</Ctx.Provider>;
}
