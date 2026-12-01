/**
 * The server for tests (convex-test), with sign-in as it really is: Convex Auth's core component is registered, and
 * `t.withIdentity(person)` signs that person in the way a Google sign-in does once Google has answered: the app's
 * user callbacks run (convex/users.ts: `createUser` the first time, `onSignIn` every time) and the core issues a
 * session, whose id is the subject of the caller's token. Only Google itself is left out.
 *
 * A person is `{ subject, name?, picture?, email? }`: `subject` stands for their Google account id.
 */
import { registerCore, sessionIdentity } from "@convex-dev/auth/test";
import { convexTest } from "convex-test";
import { defineSchema } from "convex/server";
import { api, components, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");
// The shipped component only reads; tests add a way to write the rows it reads (tests/legacyFixture.ts).
const legacyModules = { ...import.meta.glob("../convex/legacyBetterAuth/**/*.ts"), "../convex/legacyBetterAuth/fixture.ts": () => import("./legacyFixture") };
/** What is left of Better Auth has no schema: its tables are read as they lie. */
const legacySchema = defineSchema({}, { schemaValidation: false, strictTableNameTypes: false });

export interface Person { subject: string; name?: string; picture?: string; email?: string }
type Raw = ReturnType<typeof convexTest>;
type Caller = Pick<Raw, "query" | "mutation" | "action">;

export function backend() {
  // Convex Auth checks the issuer of the tokens it signs against the deployment's own address.
  process.env.CONVEX_CLOUD_URL ??= "https://example-deployment.convex.cloud";
  const t = convexTest(schema, modules);
  registerCore(t);
  t.registerComponent("betterAuth", legacySchema, legacyModules);
  const raw = t.withIdentity.bind(t);
  const users = new Map<string, Id<"users">>(), sessions = new Map<string, Promise<Caller>>(), refreshTokens = new Map<string, string>();
  const signIn = async (who: Person): Promise<Caller> => {
    const method = { name: "google" as const, profile: { id: who.subject, email: who.email, emailVerified: !!who.email, name: who.name, picture: who.picture } };
    let userId = users.get(who.subject);
    if (!userId) users.set(who.subject, (userId = await t.mutation(internal.users.createUser, { method })));
    await t.mutation(internal.users.onSignIn, { method, userId });
    const tokens = await t.run(ctx => ctx.runMutation(components.auth.public._internal_dangerous_signIn, {
      claims: { method: "google", profile: method.profile }, componentPath: "authGoogle", userId: userId!,
      accessTokenTtlSeconds: 60, refreshInactivityTimeoutSeconds: 86_400, sessionMaxLifetimeSeconds: 86_400,
    }));
    refreshTokens.set(who.subject, tokens.refreshToken);
    return raw(sessionIdentity(tokens));
  };
  const as = (who: Person): Caller => {
    const key = JSON.stringify([who.subject, who.name, who.picture]);
    const session = () => { if (!sessions.has(key)) sessions.set(key, signIn(who)); return sessions.get(key)!; };
    return {
      query: (async (...a: unknown[]) => ((await session()).query as (...x: unknown[]) => unknown)(...a)) as Caller["query"],
      mutation: (async (...a: unknown[]) => ((await session()).mutation as (...x: unknown[]) => unknown)(...a)) as Caller["mutation"],
      action: (async (...a: unknown[]) => ((await session()).action as (...x: unknown[]) => unknown)(...a)) as Caller["action"],
    };
  };
  return Object.assign(t, {
    withIdentity: as as unknown as Raw["withIdentity"],
    /** A caller whose token names no live session: `raw({ subject })`. */
    withToken: raw,
    /** The user id a person has once they have signed in. */
    userId: async (who: Person) => { await signIn(who); return users.get(who.subject)!; },
    /** The refresh token of a person's latest session, which signing out presents. */
    refreshToken: async (who: Person) => { await as(who).query(api.userAuth.isAuthenticated, {}); return refreshTokens.get(who.subject)!; },
    /** A Better Auth account as that system stored it, for the move to Convex Auth. */
    legacyAccount: (row: { providerId: string; accountId: string; userId: string }) => t.run(ctx => ctx.runMutation((components.betterAuth as unknown as { fixture: { insertAccount: never } }).fixture.insertAccount, row as never)),
  });
}
