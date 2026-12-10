/**
 * Components. `staticHosting` (Convex's own @convex-dev/static-hosting) stores the built web app and serves it from
 * this deployment's HTTP origin (`https://<deployment>.convex.site`), next to /mcp and /oauth. It has no httpPrefix:
 * convex/http.ts owns the URL space and registers the static catch-all itself, so the exact routes keep their paths.
 * See docs/deploy.md.
 *
 * `auth` and `authGoogle` are Convex Auth (docs/auth.md): the core keeps the sessions of people who sign in, and the
 * Google component keeps which Google account is which user and serves Google's callback, under
 * `/api/auth/google` so that it stays clear of this app's own OAuth server for assistants at `/oauth/*`. The Google
 * client's id and secret are the deployment's `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`, bound here.
 */
import { defineApp } from "convex/server";
import { v } from "convex/values";
import auth from "@convex-dev/auth/convex.config.js";
import authGoogle from "@convex-dev/auth/components/google/convex.config.js";
import legacyBetterAuth from "./legacyBetterAuth/convex.config";
import staticHosting from "@convex-dev/static-hosting/convex.config";

const app = defineApp({
  env: {
    GOOGLE_CLIENT_ID: v.string(),
    GOOGLE_CLIENT_SECRET: v.string(),
  },
});
app.use(staticHosting);
app.use(auth);
app.use(legacyBetterAuth);
app.use(authGoogle, { // Where Google sends the browser back: `<CONVEX_SITE_URL>/api/auth/google/callback`.
  httpPrefix: "/api/auth/google",
  env: { CLIENT_ID: app.env.GOOGLE_CLIENT_ID, CLIENT_SECRET: app.env.GOOGLE_CLIENT_SECRET } });

export default app;
