/**
 * Convex's own auth configuration (the file name is fixed by Convex): which JWTs `ctx.auth.getUserIdentity()` accepts.
 * Here: the ones Better Auth mints for a signed-in person (convex/userAuth.ts), checked against the keys this
 * deployment serves at /api/auth/convex/jwks. It reads only the built-in CONVEX_SITE_URL, so a deployment without the
 * Google variables still deploys. Not to be confused with convex/mcpAuth.ts (assistants' credentials).
 */
import { getAuthConfigProvider } from "@convex-dev/better-auth/auth-config";
import type { AuthConfig } from "convex/server";

export default { providers: [getAuthConfigProvider()] } satisfies AuthConfig;
