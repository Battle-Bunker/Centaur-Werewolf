/**
 * Assistants' credentials: how an AI assistant proves it is connected to a person's ACCOUNT over MCP. This is the
 * app's own OAuth 2.1 server and key store. People do not sign in here: they sign in with Google through Better Auth
 * (convex/userAuth.ts, convex/identity.ts), and only a signed-in person can make or approve one of these credentials
 * (both go through the dispatcher, convex/commands.ts).
 *
 * A credential carries account permissions (shared/commands.ts AccountScope) and nothing about any room: acting in a
 * room takes a grant (convex/grants.ts), which the person approves per room on the site.
 *
 * Two ways to get one, both ending in a `credentials` row:
 *  - a pasted key: the person makes one in the app (`connect.createKey`) and gives it to their MCP client as a bearer
 *    token;
 *  - OAuth 2.1 (authorization code + PKCE, public clients, dynamic registration): the MCP client sends the person to
 *    the app's Connect page, they choose the account permissions and approve, and the client receives an access and a
 *    refresh token.
 *
 * Secrets are never stored: only their SHA-256 hashes are.
 */
import { v } from "convex/values";
import { internalQuery, type MutationCtx } from "./_generated/server";
import { internalMutation } from "./recorded";
import type { Id } from "./_generated/dataModel";
import { isAccountScope, SCOPE_ORDER, type AccountScope } from "../shared/commands";
import type { User } from "./identity";

export const KEY_DAYS = 30, ACCESS_SECONDS = 3600, REFRESH_DAYS = 30, REQUEST_MINUTES = 10;
const DAY = 86_400_000;

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
/** base64url of the SHA-256 of `text`: the S256 PKCE transform. */
export async function s256(text: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return btoa(String.fromCharCode(...digest)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
/** A fresh secret: 32 random bytes, base64url, behind a prefix that says what it is. */
export function secret(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return `${prefix}_${btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}`;
}

/** Only known account permissions, each once, in their usual order. */
export const cleanScopes = (xs: readonly string[]): AccountScope[] => SCOPE_ORDER.filter(s => xs.includes(s));

export async function createKey(ctx: MutationCtx, user: User, scopes: string[], label: string) {
  const key = secret("cwk");
  const id = await ctx.db.insert("credentials", { tokenHash: await sha256(key), user: user.id, userName: user.name, userImage: user.image, scopes: cleanScopes(scopes), label, kind: "key", expiresAt: Date.now() + KEY_DAYS * DAY });
  return { key, id };
}

/**
 * The live connection for a bearer token's hash: the account it acts for and its account permissions. Null: unknown,
 * expired or revoked, or a connection from before account connections (bound to one seat, with no account).
 */
export const resolve = internalQuery({
  args: { tokenHash: v.string() },
  handler: async (ctx, { tokenHash }) => {
    const cred = await ctx.db.query("credentials").withIndex("token", q => q.eq("tokenHash", tokenHash)).unique();
    if (!cred || cred.revokedAt || cred.expiresAt < Date.now() || !cred.user) return null;
    return { credential: cred._id, user: cred.user, userName: cred.userName ?? null, userImage: cred.userImage ?? null, scopes: cleanScopes(cred.scopes ?? []), label: cred.label, stale: (cred.lastUsedAt ?? 0) < Date.now() - 60_000 };
  },
});
export const touch = internalMutation({
  args: { credential: v.id("credentials") },
  handler: async (ctx, { credential }) => { await ctx.db.patch(credential, { lastUsedAt: Date.now() }); },
});

// ───────────────────────────── OAuth ─────────────────────────────

export const registerClient = internalMutation({
  args: { name: v.string(), redirectUris: v.array(v.string()), metaHash: v.string(), clientId: v.string() },
  handler: async (ctx, a) => {
    const same = await ctx.db.query("oauthClients").withIndex("meta", q => q.eq("metaHash", a.metaHash)).first();
    if (same) return same.clientId;
    await ctx.db.insert("oauthClients", a);
    return a.clientId;
  },
});
export const client = internalQuery({
  args: { clientId: v.string() },
  handler: (ctx, { clientId }) => ctx.db.query("oauthClients").withIndex("clientId", q => q.eq("clientId", clientId)).unique(),
});

export const startRequest = internalMutation({
  args: { keyHash: v.string(), clientId: v.string(), clientName: v.string(), redirectUri: v.string(), state: v.optional(v.string()), challenge: v.string(), scopes: v.array(v.string()) },
  handler: async (ctx, a) => { await ctx.db.insert("oauthRequests", { ...a, scopes: cleanScopes(a.scopes), status: "pending", expiresAt: Date.now() + REQUEST_MINUTES * 60_000 }); },
});

const liveRequest = async (ctx: MutationCtx, keyHash: string) => {
  const r = await ctx.db.query("oauthRequests").withIndex("key", q => q.eq("keyHash", keyHash)).unique();
  return r && r.expiresAt > Date.now() ? r : null;
};

/**
 * The person's answer on the Connect page. `completionHash` ties the answer to the browser that gave it. They may grant
 * fewer account permissions than the assistant asked for, never more.
 */
export async function answerRequest(ctx: MutationCtx, requestKey: string, completion: string, approved: { user: User; scopes: string[] } | null) {
  const r = await liveRequest(ctx, await sha256(requestKey));
  if (!r || r.status !== "pending" || !r.scopes) return "This request has expired. Start again from your assistant.";
  const granted = approved ? cleanScopes(approved.scopes.filter(s => r.scopes!.includes(s))) : [];
  if (approved && !granted.length) return "Choose at least one thing it may do.";
  await ctx.db.patch(r._id, approved
    ? { status: "approved", completionHash: await sha256(completion), user: approved.user.id, userName: approved.user.name, userImage: approved.user.image, granted }
    : { status: "denied", completionHash: await sha256(completion) });
  return null;
}

/** Releases the authorization code, once, to the browser that answered. */
export const releaseCode = internalMutation({
  args: { keyHash: v.string(), completionHash: v.string(), codeHash: v.string() },
  handler: async (ctx, a) => {
    const r = await liveRequest(ctx, a.keyHash);
    if (!r) return { error: "expired" as const };
    if (r.completionHash !== a.completionHash) return { error: "wrong_browser" as const };
    if (r.status === "denied") { await ctx.db.patch(r._id, { status: "used" }); return { denied: true as const, redirectUri: r.redirectUri, state: r.state }; }
    if (r.status !== "approved") return { error: "expired" as const };
    await ctx.db.patch(r._id, { status: "released", codeHash: a.codeHash, expiresAt: Date.now() + 60_000 });
    return { redirectUri: r.redirectUri, state: r.state };
  },
});

const issue = async (ctx: MutationCtx, into: Id<"credentials"> | null, base: { user: string; userName?: string; userImage?: string; scopes: string[]; label: string; clientId: string }, t: { accessHash: string; refreshHash: string }, retired?: string) => {
  const fields = { tokenHash: t.accessHash, expiresAt: Date.now() + ACCESS_SECONDS * 1000, refreshHash: t.refreshHash, refreshExpiresAt: Date.now() + REFRESH_DAYS * DAY, retiredRefreshHash: retired };
  if (into) { await ctx.db.patch(into, fields); return into; }
  return ctx.db.insert("credentials", { ...base, kind: "oauth", ...fields });
};

/** authorization_code grant. A code presented twice revokes what it produced. */
export const exchangeCode = internalMutation({
  args: { codeHash: v.string(), clientId: v.string(), redirectUri: v.string(), challenge: v.string(), accessHash: v.string(), refreshHash: v.string() },
  handler: async (ctx, a) => {
    const r = await ctx.db.query("oauthRequests").withIndex("code", q => q.eq("codeHash", a.codeHash)).unique();
    if (!r) return { error: "invalid_grant" };
    if (r.status === "used") { if (r.credential) await ctx.db.patch(r.credential, { revokedAt: Date.now() }); return { error: "invalid_grant" }; }
    if (r.status !== "released" || r.expiresAt < Date.now() || r.clientId !== a.clientId || r.redirectUri !== a.redirectUri || r.challenge !== a.challenge || !r.user || !r.granted) return { error: "invalid_grant" };
    const credential = await issue(ctx, null, { user: r.user, userName: r.userName, userImage: r.userImage, scopes: r.granted, label: r.clientName, clientId: r.clientId }, a);
    await ctx.db.patch(r._id, { status: "used", credential });
    return { scope: r.granted.join(" ") };
  },
});

/** refresh_token grant: the refresh token rotates. Presenting a retired one means it leaked: the connection is revoked. */
export const refresh = internalMutation({
  args: { refreshHash: v.string(), clientId: v.string(), accessHash: v.string(), newRefreshHash: v.string() },
  handler: async (ctx, a) => {
    const cred = await ctx.db.query("credentials").withIndex("refresh", q => q.eq("refreshHash", a.refreshHash)).unique();
    if (!cred) {
      const leaked = await ctx.db.query("credentials").withIndex("retired", q => q.eq("retiredRefreshHash", a.refreshHash)).unique();
      if (leaked) await ctx.db.patch(leaked._id, { revokedAt: Date.now() });
      return { error: "invalid_grant" };
    }
    if (cred.revokedAt || cred.clientId !== a.clientId || (cred.refreshExpiresAt ?? 0) < Date.now() || !cred.user) return { error: "invalid_grant" };
    await issue(ctx, cred._id, { user: cred.user, scopes: cred.scopes ?? [], label: cred.label, clientId: a.clientId }, { accessHash: a.accessHash, refreshHash: a.newRefreshHash }, a.refreshHash);
    return { scope: cleanScopes(cred.scopes ?? []).join(" ") };
  },
});

/** RFC 7009: revoke by access or refresh token. Always succeeds from the caller's point of view. */
export const revokeByToken = internalMutation({
  args: { hash: v.string() },
  handler: async (ctx, { hash }) => {
    const cred = (await ctx.db.query("credentials").withIndex("token", q => q.eq("tokenHash", hash)).unique())
      ?? (await ctx.db.query("credentials").withIndex("refresh", q => q.eq("refreshHash", hash)).unique());
    if (cred && !cred.revokedAt) await ctx.db.patch(cred._id, { revokedAt: Date.now() });
  },
});

/** Which account permissions an OAuth `scope` parameter asks for: the known ones it names, or all of them when it names none. */
export function askedScopes(param: string | null): AccountScope[] {
  const named = (param ?? "").split(/\s+/).filter(isAccountScope);
  return named.length ? cleanScopes(named) : [...SCOPE_ORDER];
}
