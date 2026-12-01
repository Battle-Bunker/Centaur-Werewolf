/**
 * Sign-in for people: Convex Auth with Google as the only method (docs/auth.md).
 *
 * Not to be confused with convex/mcpAuth.ts, which is this app's OWN OAuth 2.1 server and bearer keys for AI
 * assistants (/oauth/*, /mcp). The two meet in one place only: a person must be signed in here before they can make
 * or approve one of those assistant credentials (convex/commands.ts).
 *
 * The functions exported here are the ones the browser calls (src/app/account.tsx): start a Google sign-in, complete
 * it after Google's redirect, refresh the session, sign out. Google's callback itself is served by the Google
 * component at /api/auth/google/callback (convex/convex.config.ts). The game's functions never call any of this: they
 * read the caller through convex/identity.ts.
 */
import { setupGoogle } from "@convex-dev/auth/methods/google/server";
import { setupConvexAuth } from "@convex-dev/auth/server";
import { components, internal } from "./_generated/api";
import { appUrl } from "./mcp";

const auth = setupConvexAuth({ component: components.auth });
export const { signOut, refreshSession, isAuthenticated } = auth;

// A sign-in may return only to the web app's own origin.
export const { startSignInWithGoogle, completeSignInWithGoogle } = setupGoogle(auth, { component: components.authGoogle, allowedRedirectOrigins: [appUrl()] })
  .attachUserCallbacks({ createUser: internal.users.createUser, onSignIn: internal.users.onSignIn });
