/**
 * Grants: an assistant's access to ONE room (docs/auth.md, "Assistants").
 *
 * An assistant's connection belongs to a person's account (convex/mcpAuth.ts) and does nothing in any room by itself.
 * To act at a table it asks for a grant (the grant_request tool): the person opens the grant page on this site
 * (`#/grant/<request>`), signed in as the same account, and chooses which room permissions to hand over
 * (shared/commands.ts RoomPermission) and for how long. The assistant then collects the grant code once (grant_await)
 * and passes it as the `grant` argument of every room tool.
 *
 * What a code is bound to, all checked on every call (`resolveCode`):
 *  - the connection that asked for it: a code presented by any other connection, even one of the same person's, is
 *    unknown;
 *  - one room and one seat: the room tool acts as that seat in that room, whatever else the call says, so a code cannot
 *    reach another room; if the person leaves the table (their seat is gone) the code is dead;
 *  - the permissions granted, which never exceed what was asked for (and "host" only if the person hosted the table
 *    when approving; the host's own commands still check the seat is host at the time);
 *  - an expiry the person chose (at most 7 days), and revocation: by the person (the app, any time), by the assistant
 *    (grant_release), or with its connection (revoking a connection kills every grant it holds, as its calls fail).
 *
 * Only hashes of request ids and codes are stored. A request can be answered only by the account the connection
 * belongs to, and its code is released only to that connection, once.
 */
import { ConvexError, v } from "convex/values";
import { internalQuery, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internalMutation } from "./recorded";
import type { Doc, Id } from "./_generated/dataModel";
import { GRANT_HOURS, PERMISSION_ORDER, type RoomPermission } from "../shared/commands";
import { SIGNED_OUT, userOf, type User } from "./identity";
import { sha256 } from "./mcpAuth";
import { site } from "./mcp";
import { loadScope, type Scope } from "./scope";
import { gateOf } from "./presence";
import { rulesOf } from "../shared/settings";
import type { Game } from "./game";

export const REQUEST_MINUTES = 10;
/** How many unanswered requests one connection may have at once. */
export const PENDING_MAX = 5;
const HOUR = 3_600_000;
const fail = (message: string): never => { throw new ConvexError(message); };

/** Only known room permissions, each once, in order, always with "view". */
export const cleanPermissions = (xs: readonly string[]): RoomPermission[] => PERMISSION_ORDER.filter(p => p === "view" || xs.includes(p));

const live = (g: Doc<"grants">, now: number) => g.status === "issued" && !g.revokedAt && (g.expiresAt ?? 0) > now;
/** Live, and its seat still at the table: what the lists show. */
async function usable(ctx: QueryCtx, gs: Doc<"grants">[]) {
  const now = Date.now(), out: Doc<"grants">[] = [];
  for (const g of gs) if (live(g, now) && g.player && (await ctx.db.get(g.player))?.room === g.room) out.push(g);
  return out;
}

// ───────────── the assistant's side (called by convex/mcp.ts) ─────────────

/** grant_request: records a request for one room. Answers with the room's code, or why not. */
export const request = internalMutation({
  args: { credential: v.id("credentials"), user: v.string(), requestHash: v.string(), room: v.string(), asked: v.array(v.string()), reason: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const room = await ctx.db.query("rooms").withIndex("code", q => q.eq("code", a.room.toUpperCase())).unique();
    if (!room) return { error: `There is no room ${a.room.toUpperCase()}.` };
    const now = Date.now();
    // Already holding a grant here that covers what is asked: nothing for the person to approve again.
    const asked = cleanPermissions(a.asked);
    for (const g of await ctx.db.query("grants").withIndex("credential", q => q.eq("credential", a.credential)).collect()) {
      if (g.room !== room._id) continue;
      const r = await resolved(ctx, g);
      if (r && asked.every(p => r.permissions.includes(p))) return { held: { room: room.code, permissions: r.permissions, expiresAt: r.expiresAt } };
    }
    const open = (await ctx.db.query("grants").withIndex("credential", q => q.eq("credential", a.credential)).collect()).filter(g => g.status === "pending" && g.requestExpiresAt > now);
    if (open.length >= PENDING_MAX) return { error: `This connection already has ${open.length} requests waiting for an answer. Wait for those (grant_await), or for them to expire (${REQUEST_MINUTES} minutes).` };
    await ctx.db.insert("grants", { requestHash: a.requestHash, credential: a.credential, user: a.user, room: room._id, asked: cleanPermissions(a.asked), reason: a.reason || undefined, status: "pending", requestExpiresAt: now + REQUEST_MINUTES * 60_000 });
    return { room: room.code, expiresAt: now + REQUEST_MINUTES * 60_000 };
  },
});

/** grant_await: the answer so far. An approved request's code is released here, once, to the connection that asked. */
export const collect = internalMutation({
  args: { credential: v.id("credentials"), requestHash: v.string(), codeHash: v.string() },
  handler: async (ctx, a) => {
    const g = await ctx.db.query("grants").withIndex("request", q => q.eq("requestHash", a.requestHash)).unique();
    if (!g || g.credential !== a.credential) return { status: "unknown" as const };
    const room = await ctx.db.get(g.room);
    if (g.status === "issued") return { status: "collected" as const };
    if (g.status === "denied") return { status: "denied" as const };
    if (g.requestExpiresAt < Date.now() || !room) return { status: "expired" as const };
    if (g.status === "pending") return { status: "pending" as const, room: room.code };
    await ctx.db.patch(g._id, { status: "issued", codeHash: a.codeHash });
    return { status: "granted" as const, room: room.code, permissions: g.permissions ?? [], expiresAt: g.expiresAt ?? 0 };
  },
});

/** Hold on to the request's answer: has anything happened since `pending`? (A query, so waiting costs no writes.) */
export const answered = internalQuery({
  args: { credential: v.id("credentials"), requestHash: v.string() },
  handler: async (ctx, a) => {
    const g = await ctx.db.query("grants").withIndex("request", q => q.eq("requestHash", a.requestHash)).unique();
    return !g || g.credential !== a.credential || g.status !== "pending" || g.requestExpiresAt < Date.now();
  },
});

/**
 * The grant a room tool's code stands for, presented by `credential`: the seat and room it acts as and what it may
 * do. Every way it can fail says only that the code does not work here (unknown, another connection's, revoked,
 * expired, the seat gone), so a code reveals nothing to whoever holds it without the connection.
 */
export const resolveCode = internalQuery({
  args: { credential: v.id("credentials"), codeHash: v.string() },
  handler: async (ctx, a) => {
    const g = await ctx.db.query("grants").withIndex("code", q => q.eq("codeHash", a.codeHash)).unique();
    return g && g.credential === a.credential ? resolved(ctx, g) : null;
  },
});
/**
 * The same, by room code: this connection's live grant for that room, if it holds one. A grant only ever works for
 * the connection it was issued to, so the room code names it as surely as the grant code does: this is how an
 * assistant that lost its code (a new chat, a restart) or was granted a table from the app goes on playing.
 */
export const resolveRoom = internalQuery({
  args: { credential: v.id("credentials"), room: v.string() },
  handler: async (ctx, a) => {
    const room = await ctx.db.query("rooms").withIndex("code", q => q.eq("code", a.room.toUpperCase())).unique();
    if (!room) return null;
    const mine = (await ctx.db.query("grants").withIndex("credential", q => q.eq("credential", a.credential)).collect()).filter(g => g.room === room._id);
    for (const g of mine.sort((x, y) => (y.expiresAt ?? 0) - (x.expiresAt ?? 0))) { const r = await resolved(ctx, g); if (r) return r; }
    return null;
  },
});
async function resolved(ctx: QueryCtx, g: Doc<"grants">) {
  const now = Date.now();
  if (!live(g, now) || !g.player) return null;
  const player = await ctx.db.get(g.player), room = await ctx.db.get(g.room);
  if (!player || !room || player.room !== room._id || player.user !== g.user) return null;
  return { grant: g._id, player: player._id, name: player.name, code: room.code, permissions: cleanPermissions(g.permissions ?? []), expiresAt: g.expiresAt!, stale: (g.lastUsedAt ?? 0) < now - 60_000 };
}
export const touch = internalMutation({
  args: { grant: v.id("grants") },
  handler: async (ctx, { grant }) => { await ctx.db.patch(grant, { lastUsedAt: Date.now() }); },
});

/**
 * Whether a seat this connection holds a grant for is silenced right now (convex/presence.ts: a Hush's cut). While it
 * is, the whole connection fails exactly as an unreachable server would, account tools included: otherwise an account
 * call that still answered would tell a cut from a real outage.
 */
export const silenced = internalQuery({
  args: { credential: v.id("credentials"), now: v.number() },
  handler: async (ctx, { credential, now }) => {
    for (const g of await usable(ctx, await ctx.db.query("grants").withIndex("credential", q => q.eq("credential", credential)).collect())) {
      const room = await ctx.db.get(g.room);
      if (!room || room.phase === "lobby" || room.phase === "ended") continue;
      const scope = await loadScope(ctx, { player: g.player! }, room.code);
      if (scope?.me && !gateOf(scope.room.game as Game | undefined, scope.room.phase, rulesOf(scope.room.settings.rules), scope.seat, now).open) return true;
    }
    return false;
  },
});

/** grant_release: the assistant gives up one of its own grants. */
export const release = internalMutation({
  args: { credential: v.id("credentials"), codeHash: v.optional(v.string()), grant: v.optional(v.id("grants")) },
  handler: async (ctx, a) => {
    const g = a.grant ? await ctx.db.get(a.grant) : a.codeHash ? await ctx.db.query("grants").withIndex("code", q => q.eq("codeHash", a.codeHash)).unique() : null;
    if (!g || g.credential !== a.credential) return false;
    if (!g.revokedAt) await ctx.db.patch(g._id, { revokedAt: Date.now() });
    return true;
  },
});

/** account_view: who the connection acts for, and the grants it holds now (never their codes). */
export const accountView = internalQuery({
  args: { credential: v.id("credentials") },
  handler: async (ctx, { credential }) => {
    const cred = await ctx.db.get(credential);
    const grants = await usable(ctx, await ctx.db.query("grants").withIndex("credential", q => q.eq("credential", credential)).collect());
    return {
      actingFor: cred?.userName ?? null,
      connection: cred?.label ?? null,
      accountPermissions: cred?.scopes ?? [],
      grants: await Promise.all(grants.map(async g => ({ room: (await ctx.db.get(g.room))?.code ?? null, permissions: g.permissions ?? [], expiresAt: g.expiresAt ?? 0, lastUsedAt: g.lastUsedAt ?? null }))),
      howToUse: grants.length ? "Pass a table's room code as the \"grant\" argument of every room tool there (e.g. \"grant\": \"ABCD\")." : "No grants yet. For a table: grant_request { \"room\": \"ABCD\" }, give the person the link, then grant_await. The person can also grant you a table from the app (Assistants, at the table).",
    };
  },
});

// ───────────── the person's side (the dispatcher's grant.* handlers, and the grant page) ─────────────

async function byRequest(ctx: QueryCtx, requestKey: string) {
  const requestHash = await sha256(requestKey);
  return ctx.db.query("grants").withIndex("request", q => q.eq("requestHash", requestHash)).unique();
}
const EXPIRED = "This request has expired. Ask your assistant to ask again.";
const NOT_YOURS = "This request is from an assistant connected to another account. Sign in as that account to answer it.";

/** grant.approve: the person, seated in the request's room, hands over some of what was asked for. */
export async function approve(ctx: MutationCtx, s: Scope, user: User, a: { request: string; permissions: string[]; hours: number }) {
  const g = await byRequest(ctx, a.request);
  if (!g || g.status !== "pending" || g.requestExpiresAt < Date.now()) return fail(EXPIRED);
  if (g.user !== user.id) return fail(NOT_YOURS);
  if (g.room !== s.room._id || !s.me) return fail("Answer this request from its own table.");
  const cred = await ctx.db.get(g.credential);
  if (!cred || cred.revokedAt || cred.user !== user.id) return fail("That assistant is no longer connected to your account.");
  if (!(GRANT_HOURS as readonly number[]).includes(a.hours)) return fail("Not one of the offered durations.");
  // Never more than was asked for; "view" always; "host" only from the host.
  const permissions = cleanPermissions(a.permissions.filter(p => g.asked.includes(p)));
  if (permissions.includes("host") && s.room.host !== s.me._id) return fail("Only the host can hand over the table.");
  const now = Date.now();
  await ctx.db.patch(g._id, { status: "approved", player: s.me._id, permissions, expiresAt: now + a.hours * HOUR, requestExpiresAt: Math.max(g.requestExpiresAt, now + REQUEST_MINUTES * 60_000) });
  return { permissions, expiresAt: now + a.hours * HOUR };
}

/**
 * grant.give: the person, seated at this table, hands it to one of their connected assistants without waiting for it to
 * ask (the Assistants dialog). The grant has no code: the assistant uses it by passing the room's code as `grant`.
 */
export async function give(ctx: MutationCtx, s: Scope, user: User, a: { connection: string; permissions: string[]; hours: number }) {
  if (!s.me) return fail("Sit at this table first.");
  const cid = ctx.db.normalizeId("credentials", a.connection);
  const cred = cid && (await ctx.db.get(cid));
  if (!cred || cred.revokedAt || cred.user !== user.id) return fail("That assistant is not connected to your account.");
  if (!(cred.scopes ?? []).includes("grants:request")) return fail("That connection may not act at tables (it was connected without \"ask for grants\"). Connect it again with that permission.");
  if (!(GRANT_HOURS as readonly number[]).includes(a.hours)) return fail("Not one of the offered durations.");
  const permissions = cleanPermissions(a.permissions);
  if (permissions.includes("host") && s.room.host !== s.me._id) return fail("Only the host can hand over the table.");
  const now = Date.now();
  // One grant per connection and table: giving again replaces what it had here.
  for (const g of await ctx.db.query("grants").withIndex("credential", q => q.eq("credential", cred._id)).collect())
    if (g.room === s.room._id && live(g, now)) await ctx.db.patch(g._id, { revokedAt: now });
  await ctx.db.insert("grants", { requestHash: await sha256(crypto.randomUUID()), credential: cred._id, user: user.id, room: s.room._id, asked: permissions, status: "issued", requestExpiresAt: now, player: s.me._id, permissions, expiresAt: now + a.hours * HOUR });
  return { permissions, expiresAt: now + a.hours * HOUR, room: s.room.code };
}

export async function deny(ctx: MutationCtx, user: User, requestKey: string) {
  const g = await byRequest(ctx, requestKey);
  if (!g || g.status !== "pending" || g.requestExpiresAt < Date.now()) return fail(EXPIRED);
  if (g.user !== user.id) return fail(NOT_YOURS);
  await ctx.db.patch(g._id, { status: "denied" });
}

export async function revoke(ctx: MutationCtx, user: User, id: string) {
  const gid = ctx.db.normalizeId("grants", id);
  const g = gid && (await ctx.db.get(gid));
  if (!g || g.user !== user.id) return fail("That is not one of your grants.");
  if (!g.revokedAt) await ctx.db.patch(g._id, { revokedAt: Date.now() });
}

/** Revoking a connection: its own row, and its grants with it (they would fail anyway; this keeps the lists honest). */
export async function revokeConnection(ctx: MutationCtx, user: User, id: string) {
  const cid = ctx.db.normalizeId("credentials", id);
  const cred = cid && (await ctx.db.get(cid));
  if (!cred || cred.user !== user.id) return fail("That is not one of your connections.");
  const now = Date.now();
  await ctx.db.patch(cred._id, { revokedAt: now });
  for (const g of await ctx.db.query("grants").withIndex("credential", q => q.eq("credential", cred._id)).collect()) if (!g.revokedAt) await ctx.db.patch(g._id, { revokedAt: now });
}

/** A seat's live grants, for the room view (the person's own seat only). */
export async function seatGrants(ctx: QueryCtx, player: Id<"players">) {
  const now = Date.now();
  const rows = (await ctx.db.query("grants").withIndex("player", q => q.eq("player", player)).collect()).filter(g => live(g, now));
  return Promise.all(rows.map(async g => ({ id: g._id, label: (await ctx.db.get(g.credential))?.label ?? "An assistant", permissions: cleanPermissions(g.permissions ?? []), expiresAt: g.expiresAt!, lastUsedAt: g.lastUsedAt ?? null })));
}

/** What the grant page shows: who asks, for which room, for what. Only to the signed-in account the request is for. */
export const requestInfo = query({
  args: { request: v.string(), token: v.optional(v.string()) },
  handler: async (ctx, { request, token }) => {
    const user = await userOf(ctx, token);
    if (!user) throw new ConvexError(SIGNED_OUT);
    const g = await byRequest(ctx, request);
    if (!g || (g.status === "pending" && g.requestExpiresAt < Date.now())) return null;
    if (g.user !== user.id) return { wrongAccount: true as const };
    const room = await ctx.db.get(g.room), cred = await ctx.db.get(g.credential);
    if (!room || !cred) return null;
    const me = await ctx.db.query("players").withIndex("user", q => q.eq("user", user.id).eq("room", room._id)).unique();
    return {
      wrongAccount: false as const,
      client: cred.label, kind: cred.kind, connectionLive: !cred.revokedAt && cred.user === user.id,
      room: room.code, phase: room.phase, seat: me ? { name: me.name, host: room.host === me._id } : null,
      asked: cleanPermissions(g.asked), reason: g.reason ?? null, status: g.status, expiresAt: g.requestExpiresAt,
      granted: g.status === "approved" || g.status === "issued" ? { permissions: g.permissions ?? [], expiresAt: g.expiresAt ?? 0 } : null,
    };
  },
});

/** The person's assistant connections and the live grants each holds: the Connect dialog's lists. */
export const mine = query({
  args: { token: v.optional(v.string()) },
  handler: async (ctx, { token }) => {
    const user = await userOf(ctx, token);
    if (!user) throw new ConvexError(SIGNED_OUT);
    const now = Date.now();
    const creds = (await ctx.db.query("credentials").withIndex("user", q => q.eq("user", user.id)).collect())
      .filter(c => !c.revokedAt && (c.kind === "oauth" ? (c.refreshExpiresAt ?? 0) : c.expiresAt) > now);
    const connections = await Promise.all(creds.map(async c => ({
      id: c._id, label: c.label, kind: c.kind, scopes: c.scopes ?? [], lastUsedAt: c.lastUsedAt ?? null, createdAt: c._creationTime,
      grants: await Promise.all((await usable(ctx, await ctx.db.query("grants").withIndex("credential", q => q.eq("credential", c._id)).collect())).map(async g => ({
        id: g._id, room: (await ctx.db.get(g.room))?.code ?? "?", permissions: cleanPermissions(g.permissions ?? []), expiresAt: g.expiresAt!, lastUsedAt: g.lastUsedAt ?? null,
      }))),
    })));
    return { mcpUrl: `${site()}/mcp`, connections };
  },
});
