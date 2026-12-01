/**
 * Components. `staticHosting` (Convex's own @convex-dev/static-hosting) stores the built web app and serves it from
 * this deployment's HTTP origin (`https://<deployment>.convex.site`), next to /mcp and /oauth. It has no httpPrefix:
 * convex/http.ts owns the URL space and registers the static catch-all itself, so the exact routes keep their paths.
 * See docs/deploy.md. `betterAuth` holds the accounts and sessions of people who sign in with Google
 * (convex/userAuth.ts, docs/auth.md); its tables live inside the component, apart from the game's schema.
 */
import { defineApp } from "convex/server";
import betterAuth from "@convex-dev/better-auth/convex.config";
import staticHosting from "@convex-dev/static-hosting/convex.config";

const app = defineApp();
app.use(staticHosting);
app.use(betterAuth);

export default app;
