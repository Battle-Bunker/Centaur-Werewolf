/**
 * Who is using this browser. A person signs in with Google through Convex Auth (convex/userAuth.ts); the Convex client then
 * carries their identity, and the server decides everything from that (convex/identity.ts). Nothing here grants
 * anything: a browser that pretended to be signed in would only be refused by the server.
 *
 * On a development backend that allows it (the server says so in `identity.status`), "sign in as a development user"
 * keeps a random id in localStorage instead (`cw.token`), which the server accepts only there.
 */
import { useOauth, useSignInWithGoogle } from "@convex-dev/auth/methods/google/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import { devIdentity, legacyPresets, TOKEN } from "./session";

export interface Account {
  /** loading: not known yet. out: nobody is signed in. in: the server will recognise this browser's calls. */
  state: "loading" | "out" | "in";
  name: string | null;
  image: string | null;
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

const Ctx = createContext<Account | null>(null);
export const useAccount = () => useContext(Ctx)!;

const FLOW_ERRORS: Record<string, string> = {
  ACCESS_DENIED: "Sign-in was cancelled.",
  EXPIRED: "That sign-in took too long. Try again.",
  INVALID_FLOW: "That sign-in cannot be completed in this browser. Try again.",
  OTHER_ERROR: "Google sign-in did not complete. Try again.",
};

export function AccountProvider({ children }: { children: ReactNode }) {
  const status = useQuery(api.identity.status);
  // Convex Auth keeps this on "loading" while a sign-in that has just come back from Google is being completed.
  const convexAuth = useConvexAuth();
  const { signIn: toGoogle } = useSignInWithGoogle(api.userAuth);
  const { flowError } = useOauth();
  const { signOut: endSession } = useAuthActions();
  const dev = !!status?.devBypass && !!TOKEN;
  const state: Account["state"] = status === undefined ? "loading" : dev ? "in" : convexAuth.isAuthenticated ? "in" : convexAuth.isLoading ? "loading" : "out";
  const me = useQuery(api.users.me, state === "in" && !dev ? {} : "skip");
  const [startError, setStartError] = useState<string | null>(null);
  const error = startError ?? (flowError ? FLOW_ERRORS[flowError.error] ?? FLOW_ERRORS.OTHER_ERROR : null);

  // Once signed in: presets this browser saved before accounts become this person's, and the old token is forgotten.
  const claim = useMutation(api.presets.claimLegacy);
  useEffect(() => {
    const legacy = state === "in" ? legacyPresets.token() : null;
    if (legacy) void claim({ legacy, ...(dev ? { token: legacy } : {}) }).then(() => legacyPresets.done(!dev), () => {});
  }, [state, dev, claim]);

  const signIn = useCallback(async () => {
    setStartError(null);
    // Back to the exact address left: an invite (#/CODE) or a request to connect (#/connect/…) included.
    const r = await toGoogle({ redirectTo: `${location.origin}${location.pathname}${location.hash}` });
    if (r.status === "error") setStartError("Sign-in could not start. Try again.");
  }, [toGoogle]);
  const devSignIn = useCallback(() => { devIdentity.make(); location.reload(); }, []);
  const signOut = useCallback(async () => {
    if (dev) devIdentity.clear(); else await endSession().catch(() => {});
    location.reload();
  }, [dev, endSession]);

  const account = useMemo<Account>(() => ({
    state, dev, google: status?.google ?? null, devBypass: !!status?.devBypass, error,
    name: dev ? null : me?.name ?? null, image: dev ? null : me?.image ?? null,
    signIn, devSignIn, signOut,
  }), [state, dev, status?.google, status?.devBypass, error, me?.name, me?.image, signIn, devSignIn, signOut]);
  return <Ctx.Provider value={account}>{children}</Ctx.Provider>;
}
