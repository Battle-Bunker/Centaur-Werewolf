/**
 * Convex's own auth configuration (the file name is fixed by Convex): which JWTs `ctx.auth.getUserIdentity()` accepts.
 * Here: the access tokens Convex Auth mints for a signed-in person (convex/userAuth.ts), which the deployment signs
 * with its own key. Not to be confused with convex/mcpAuth.ts (assistants' credentials).
 */
import { convexAuthProvider } from "@convex-dev/auth/server";
import type { AuthConfig } from "convex/server";

export default { providers: [convexAuthProvider()] } satisfies AuthConfig;
