/**
 * Sign-in for people: Better Auth with Google as the only method, stored in the Better Auth Convex component.
 *
 * Not to be confused with convex/mcpAuth.ts, which is this app's OWN OAuth 2.1 server and bearer keys for AI
 * assistants (/oauth/*, /mcp). The two meet in one place only: a person must be signed in here before they can make
 * or approve one of those assistant credentials (convex/commands.ts).
 *
 * Routes (registered in convex/http.ts): everything under /api/auth/ (sign-in, the Google callback
 * /api/auth/callback/google, the session, the Convex JWT and its keys) and /.well-known/openid-configuration.
 *
 * The app talks to these routes with the cross-domain plugin (session kept in the browser's storage and sent in a
 * header), which is what lets one code path serve both layouts: the deployed app, on the same origin as these routes,
 * and local development, where Vite (localhost:5173) and the backend (127.0.0.1:3211) are different sites.
 *
 * Only imported by convex/http.ts: the game's functions read the caller through convex/identity.ts.
 */
import { createClient, type GenericCtx } from "@convex-dev/better-auth";
import { convex, crossDomain } from "@convex-dev/better-auth/plugins";
import { betterAuth } from "better-auth/minimal";
import { components } from "./_generated/api";
import type { DataModel } from "./_generated/dataModel";
import authConfig from "./auth.config";
import { appUrl } from "./mcp";

declare const process: { env: Record<string, string | undefined> };

export const authComponent = createClient<DataModel>(components.betterAuth);

/** The only origin a sign-in may return to and the only one allowed to call /api/auth from a browser: the web app's. */
export const trustedOrigins = () => [appUrl()];

export const createAuth = (ctx: GenericCtx<DataModel>) => {
  const clientId = process.env.GOOGLE_CLIENT_ID, clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return betterAuth({
    baseURL: process.env.CONVEX_SITE_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    trustedOrigins: trustedOrigins(),
    database: authComponent.adapter(ctx),
    // Google and nothing else: no passwords, no other provider. The account's name and picture are taken from Google
    // again at every sign-in, since a player's name at the table is their Google display name.
    socialProviders: clientId && clientSecret ? { google: { clientId, clientSecret, prompt: "select_account", overrideUserInfoOnSignIn: true } } : {},
    plugins: [
      crossDomain({ siteUrl: appUrl() }),
      // What the game's functions learn about the caller: an id (the subject), a name and a picture. No email address.
      convex({ authConfig, jwt: { definePayload: ({ user }) => ({ name: user.name, picture: user.image ?? undefined }) } }),
    ],
  });
};
