// @vitest-environment edge-runtime
/**
 * Account connections and room grants, end to end through the real MCP endpoint (convex/mcp.ts over convex-test's
 * HTTP router), the dispatcher and the grant page's query: an assistant connected to an account can act in a room only
 * with a grant code the person approved for that room, and only for what they granted.
 */
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");
const ada = { subject: "user-ada", name: "Ada Lovelace" }, bo = { subject: "user-bo", name: "Bo" };
type T = ReturnType<typeof convexTest>;
type Who = typeof ada;

beforeEach(() => { process.env.CONVEX_SITE_URL = "https://example-deployment.convex.site"; delete process.env.AUTH_DEV_BYPASS; });

async function mcp(t: T, key: string, method: string, params: Record<string, unknown> = {}) {
  const res = await t.fetch("/mcp", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  return { status: res.status, body: res.status === 200 ? await res.json() : null };
}
/** A tool call: its data, or `{ refused }` with the tool's own words. */
async function tool(t: T, key: string, name: string, args: Record<string, unknown> = {}): Promise<Record<string, any>> {
  const { status, body } = await mcp(t, key, "tools/call", { name, arguments: args });
  if (status !== 200) return { http: status };
  return body.result.isError ? { refused: body.result.content[0].text as string } : body.result.structuredContent.data;
}
const run = (t: T, who: Who, id: string, args: Record<string, unknown>, code?: string) => t.withIdentity(who).mutation(api.commands.run, { id, code, args });
const keyFor = async (t: T, who: Who, scopes: string[] = ["grants:request", "rooms:list", "rooms:create", "rooms:join", "presets:read", "presets:write"]) =>
  ((await run(t, who, "connect.createKey", { scopes, label: "test assistant" })) as { key: string }).key;
/** Asks for a grant over MCP and has `who` approve it on the grant page. Returns the code. */
async function granted(t: T, key: string, who: Who, room: string, permissions: string[], approve = permissions, hours = 24) {
  const r = await tool(t, key, "grant_request", { room, permissions, reason: "To play for you." });
  expect(r.url).toMatch(new RegExp(`/#/grant/${r.request}$`));
  await run(t, who, "grant.approve", { request: r.request, permissions: approve, hours }, room);
  const g = await tool(t, key, "grant_await", { request: r.request, seconds: 1 });
  expect(g.status).toBe("granted");
  return g.grant as string;
}

describe("an account connection", () => {
  test("lists account tools by its permissions, and acts outside rooms only within them", async () => {
    const t = convexTest(schema, modules);
    const narrow = await keyFor(t, ada, ["rooms:list"]);
    const names = (await mcp(t, narrow, "tools/list")).body.result.tools.map((x: { name: string }) => x.name).sort();
    expect(names).toEqual(["account_view", "rooms_list", "rules_read"]);
    expect((await tool(t, narrow, "room_create")).refused).toMatch(/rooms:create/);
    expect((await tool(t, narrow, "grant_request", { room: "ABCD", permissions: ["view"] })).refused).toMatch(/grants:request/);
    expect((await tool(t, narrow, "rules_read")).rules).toMatch(/CENTAUR WEREWOLF/);
    const init = (await mcp(t, narrow, "initialize", { protocolVersion: "2025-06-18" })).body.result.instructions as string;
    expect(init).toMatch(/grant_request/);
    expect(init).toMatch(/Ada Lovelace/);

    const key = await keyFor(t, ada);
    const { code } = await tool(t, key, "room_create");
    expect(code).toMatch(/^[A-Z]{4}$/);
    expect((await tool(t, key, "rooms_list")).rooms).toEqual([{ code, name: "Ada Lovelace", host: true, phase: "lobby", players: 1 }]);
    expect((await tool(t, key, "account_view"))).toMatchObject({ actingFor: "Ada Lovelace", grants: [] });
  });

  test("a room tool without a grant is refused, whatever room it is", async () => {
    const t = convexTest(schema, modules);
    const key = await keyFor(t, ada);
    const { code } = await tool(t, key, "room_create");
    expect((await tool(t, key, "room_view")).refused).toMatch(/pass "grant"/);
    expect((await tool(t, key, "chat_send", { text: "hi" })).refused).toMatch(/pass "grant"/);
    expect((await tool(t, key, "room_view", { grant: "cwg_madeup-madeup-madeup-madeup" })).refused).toMatch(/does not work here/);
    expect(await t.run(ctx => ctx.db.query("messages").collect())).toHaveLength(0);
    expect(code).toBeTruthy();
  });

  test("an old seat-bound credential no longer authenticates", async () => {
    const t = convexTest(schema, modules);
    const { code } = (await run(t, ada, "room.create", {})) as { code: string };
    const old = "cwk_old-seat-key-0123456789abcdef";
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(old))), b => b.toString(16).padStart(2, "0")).join("");
    await t.run(async ctx => {
      const room = (await ctx.db.query("rooms").first())!, player = (await ctx.db.query("players").first())!;
      await ctx.db.insert("credentials", { tokenHash: hash, player: player._id, room: room._id, permission: "host", label: "old", kind: "key", expiresAt: Date.now() + 86_400_000 });
    });
    expect((await mcp(t, old, "tools/list")).status).toBe(401);
    expect(code).toBeTruthy();
  });
});

describe("a grant", () => {
  test("lets the connection act in that room, as that seat, with what was granted and nothing more", async () => {
    const t = convexTest(schema, modules);
    const key = await keyFor(t, ada);
    const { code } = await tool(t, key, "room_create");
    await run(t, bo, "room.join", { code });
    // Asked for play and chat; the person grants only chat.
    const grant = await granted(t, key, ada, code, ["play", "chat"], ["chat"]);
    expect(grant).toMatch(/^cwg_/);
    const view = await tool(t, key, "room_view", { grant });
    expect(view.room).toBe(code);
    expect(await tool(t, key, "chat_send", { grant, text: "hello from my assistant" })).toMatchObject({ ok: true });
    const said = await t.run(ctx => ctx.db.query("messages").collect());
    expect(said.map(m => [m.name, m.text, m.via])).toEqual([["Ada Lovelace", "hello from my assistant", "agent"]]);
    // Not granted: play, and host (not asked for).
    expect((await tool(t, key, "room_sitOut", { grant, out: true })).refused).toMatch(/does not include "play"/);
    expect((await tool(t, key, "game_start", { grant })).refused).toMatch(/does not include "host"/);
    // The account view lists it, without the code.
    const acct = await tool(t, key, "account_view");
    expect(acct.grants).toEqual([expect.objectContaining({ room: code, permissions: ["view", "chat"] })]);
    expect(JSON.stringify(acct)).not.toContain(grant);
  });

  test("cannot reach another room, even one the same person hosts", async () => {
    const t = convexTest(schema, modules);
    const key = await keyFor(t, ada);
    const first = (await tool(t, key, "room_create")).code, second = (await tool(t, key, "room_create")).code;
    const grant = await granted(t, key, ada, first, ["play", "chat", "host"]);
    // The grant decides the room: there is no way to name another.
    expect((await tool(t, key, "room_view", { grant, code: second })).refused).toMatch(/code/);
    expect((await tool(t, key, "room_view", { grant })).room).toBe(first);
    await tool(t, key, "chat_send", { grant, text: "only here" });
    const rooms = await t.run(ctx => ctx.db.query("rooms").collect());
    const msgs = await t.run(ctx => ctx.db.query("messages").collect());
    expect(msgs.map(m => rooms.find(r => r._id === m.room)!.code)).toEqual([first]);
  });

  test("works only for the connection that asked for it", async () => {
    const t = convexTest(schema, modules);
    const key = await keyFor(t, ada), other = await keyFor(t, ada);
    const { code } = await tool(t, key, "room_create");
    const grant = await granted(t, key, ada, code, ["chat"]);
    expect((await tool(t, other, "room_view", { grant })).refused).toMatch(/does not work here/);
    // Nor can another connection collect a request it did not make.
    const r = await tool(t, key, "grant_request", { room: code, permissions: ["play"] });
    await run(t, ada, "grant.approve", { request: r.request, permissions: ["play"], hours: 1 }, code);
    expect((await tool(t, other, "grant_await", { request: r.request, seconds: 1 })).status).toBe("unknown");
    expect((await tool(t, key, "grant_await", { request: r.request, seconds: 1 })).status).toBe("granted");
    // And the code is handed out once.
    expect((await tool(t, key, "grant_await", { request: r.request, seconds: 1 })).status).toBe("collected");
  });

  test("can be approved only by the account the connection belongs to, seated at that table", async () => {
    const t = convexTest(schema, modules);
    const key = await keyFor(t, ada);
    const { code } = (await run(t, bo, "room.create", {})) as { code: string };
    const r = await tool(t, key, "grant_request", { room: code, permissions: ["play"] });
    // Bo hosts the table, but the request is from Ada's assistant: Bo cannot answer it, nor even read it.
    expect(await t.withIdentity(bo).query(api.grants.requestInfo, { request: r.request })).toEqual({ wrongAccount: true });
    await expect(run(t, bo, "grant.approve", { request: r.request, permissions: ["play"], hours: 1 }, code)).rejects.toThrow(/another account/);
    // Ada is not seated there yet: the page says so, and approving is refused until she joins.
    expect((await t.withIdentity(ada).query(api.grants.requestInfo, { request: r.request }))).toMatchObject({ room: code, seat: null, asked: ["view", "play"] });
    await expect(run(t, ada, "grant.approve", { request: r.request, permissions: ["play"], hours: 1 }, code)).rejects.toThrow(/Join the room first/);
    await run(t, ada, "room.join", { code });
    // Not the host: host is not hers to give, even had it been asked for.
    const r2 = await tool(t, key, "grant_request", { room: code, permissions: ["host"] });
    await expect(run(t, ada, "grant.approve", { request: r2.request, permissions: ["host"], hours: 1 }, code)).rejects.toThrow(/Only the host/);
    await run(t, ada, "grant.approve", { request: r.request, permissions: ["play", "chat"], hours: 1 }, code);
    const g = await tool(t, key, "grant_await", { request: r.request, seconds: 1 });
    // Chat was never asked for: it is dropped.
    expect(g.permissions).toEqual(["view", "play"]);
  });

  test("a refused request yields nothing", async () => {
    const t = convexTest(schema, modules);
    const key = await keyFor(t, ada);
    const { code } = await tool(t, key, "room_create");
    const r = await tool(t, key, "grant_request", { room: code, permissions: ["play"] });
    expect((await tool(t, key, "grant_await", { request: r.request, seconds: 1 })).status).toBe("pending");
    await run(t, ada, "grant.deny", { request: r.request });
    expect((await tool(t, key, "grant_await", { request: r.request, seconds: 1 })).status).toBe("denied");
    await expect(run(t, ada, "grant.approve", { request: r.request, permissions: ["play"], hours: 1 }, code)).rejects.toThrow(/expired/);
  });

  test("stops working when it expires, is revoked or released, its connection is revoked, or its seat leaves", async () => {
    const t = convexTest(schema, modules);
    const key = await keyFor(t, ada);
    const { code } = await tool(t, key, "room_create");
    await run(t, bo, "room.join", { code });
    const view = (grant: string) => tool(t, key, "room_view", { grant, compact: true });

    // Expiry.
    const expiring = await granted(t, key, ada, code, ["view"], ["view"], 1);
    await t.run(async ctx => { for (const g of await ctx.db.query("grants").collect()) await ctx.db.patch(g._id, { expiresAt: Date.now() - 1 }); });
    expect((await view(expiring)).refused).toMatch(/does not work here/);

    // Revoked by the person, from the app.
    const revoked = await granted(t, key, ada, code, ["view"]);
    const seatList = (await t.withIdentity(ada).query(api.rooms.view, { code }))!.connections;
    expect(seatList).toHaveLength(1);
    await run(t, ada, "grant.revoke", { grant: seatList[0].id });
    expect((await view(revoked)).refused).toMatch(/does not work here/);
    // Nobody else can revoke it: the id is not theirs.
    const another = await granted(t, key, ada, code, ["view"]);
    const id = (await t.withIdentity(ada).query(api.rooms.view, { code }))!.connections[0].id;
    await expect(run(t, bo, "grant.revoke", { grant: id })).rejects.toThrow(/not one of your grants/);
    // Released by the assistant.
    expect(await tool(t, key, "grant_release", { grant: another })).toEqual({ released: true });
    expect((await view(another)).refused).toMatch(/does not work here/);

    // The seat leaves the table.
    const seat = await granted(t, key, ada, code, ["view", "play"]);
    expect((await view(seat)).room).toBe(code);
    await run(t, ada, "room.leave", {}, code);
    expect((await view(seat)).refused).toMatch(/does not work here/);

    // The connection is revoked: the key itself stops working, grants and all.
    await run(t, ada, "room.join", { code });
    const last = await granted(t, key, ada, code, ["view"]);
    const conns = (await t.withIdentity(ada).query(api.grants.mine, {})).connections;
    expect(conns[0].grants).toHaveLength(1);
    await run(t, ada, "connect.revoke", { connection: conns[0].id });
    expect((await mcp(t, key, "tools/call", { name: "room_view", arguments: { grant: last } })).status).toBe(401);
    expect((await t.withIdentity(ada).query(api.grants.mine, {})).connections).toEqual([]);
  });

  test("limits how many requests one connection may leave unanswered", async () => {
    const t = convexTest(schema, modules);
    const key = await keyFor(t, ada);
    const { code } = await tool(t, key, "room_create");
    for (let i = 0; i < 5; i++) expect((await tool(t, key, "grant_request", { room: code, permissions: ["view"] })).request).toMatch(/^cwq_/);
    expect((await tool(t, key, "grant_request", { room: code, permissions: ["view"] })).refused).toMatch(/already has 5 requests/);
    expect((await tool(t, key, "grant_request", { room: "ZZZZ", permissions: ["view"] })).refused).toMatch(/no room ZZZZ|already has/);
  });

  test("presets: the account's own without a grant, the table's with one", async () => {
    const t = convexTest(schema, modules);
    const key = await keyFor(t, ada);
    const imported = await tool(t, key, "preset_import", { text: JSON.stringify({ v: 1, name: "Mine", config: { deck: ["werewolf", "werewolf", "seer", "robber", "troublemaker", "villager"], centerCount: 3 } }) });
    expect(imported).toMatchObject({ ok: true, name: "Mine" });
    const list = await tool(t, key, "preset_list");
    expect(list.mine.map((p: { name: string }) => p.name)).toEqual(["Mine"]);
    expect(list.loaded).toBeUndefined();
    const { code } = await tool(t, key, "room_create");
    const grant = await granted(t, key, ada, code, ["view"]);
    expect((await tool(t, key, "preset_list", { grant })).loaded).toBeDefined();
    expect(await tool(t, key, "preset_save", { grant, name: "From the table" })).toMatchObject({ ok: true });
    expect((await tool(t, key, "preset_load", { grant, preset: imported.id })).refused).toMatch(/does not include "host"/);
    expect((await tool(t, key, "preset_delete", { preset: imported.id }))).toMatchObject({ ok: true, deleted: "Mine" });
  });
});

test("the grant page query and the internal surface do not leak a request to a signed-out visitor", async () => {
  const t = convexTest(schema, modules);
  await expect(t.query(api.grants.requestInfo, { request: "cwq_xxxxxxxxxxxxxxxxxxxxxxxxx" })).rejects.toThrow(/Sign in/);
  await expect(t.query(api.grants.mine, {})).rejects.toThrow(/Sign in/);
  expect(await t.query(internal.grants.resolveCode, { credential: (await t.run(ctx => ctx.db.insert("credentials", { tokenHash: "x", user: "u", scopes: [], label: "l", kind: "key", expiresAt: 0 }))), codeHash: "nothing" })).toBeNull();
});

describe("the room's code as the grant", () => {
  test("works once this connection holds a grant there, and only then", async () => {
    const t = convexTest(schema, modules);
    const key = await keyFor(t, ada), other = await keyFor(t, ada);
    const { code } = await tool(t, key, "room_create");
    // No grant yet: the room code says how to get one.
    expect((await tool(t, key, "room_view", { grant: code })).refused).toMatch(/holds no grant for room .*grant_request/);
    await granted(t, key, ada, code, ["chat"]);
    // A new chat that lost the code: the room code names the grant; lower case too.
    expect((await tool(t, key, "room_view", { grant: code.toLowerCase() })).room).toBe(code);
    expect(await tool(t, key, "chat_send", { grant: code, text: "still me" })).toMatchObject({ ok: true });
    expect((await tool(t, key, "room_sitOut", { grant: code, out: true })).refused).toMatch(/does not include "play"/);
    // Another connection of the same person has no grant there.
    expect((await tool(t, other, "room_view", { grant: code })).refused).toMatch(/holds no grant/);
    // Asking again for what it holds needs no approval.
    const again = await tool(t, key, "grant_request", { room: code, permissions: ["chat"] });
    expect(again).toMatchObject({ alreadyGranted: true, room: code });
    // Asking for more does.
    expect((await tool(t, key, "grant_request", { room: code, permissions: ["play"] })).url).toBeTruthy();
    // Released by room code, it is gone.
    expect((await tool(t, key, "grant_release", { grant: code })).released).toBe(true);
    expect((await tool(t, key, "room_view", { grant: code })).refused).toMatch(/holds no grant/);
  });

  test("the person can grant a table from the app without a request", async () => {
    const t = convexTest(schema, modules);
    const key = await keyFor(t, ada);
    const { code } = await run(t, ada, "room.create", {}) as { code: string };
    await run(t, bo, "room.join", { code });
    const conn = (await t.withIdentity(ada).query(api.grants.mine, {})).connections[0].id;
    // Bo cannot hand Ada's assistant anything; Ada can, but host only if she hosts.
    await expect(run(t, bo, "grant.give", { connection: conn, permissions: ["play"], hours: 8 }, code)).rejects.toThrow(/not connected to your account/);
    await run(t, ada, "grant.give", { connection: conn, permissions: ["view", "play", "chat", "host"], hours: 8 }, code);
    const acct = await tool(t, key, "account_view");
    expect(acct.grants).toEqual([expect.objectContaining({ room: code, permissions: ["view", "play", "chat", "host"] })]);
    expect(acct.howToUse).toMatch(/room code/);
    expect((await tool(t, key, "room_view", { grant: code })).room).toBe(code);
    expect(await tool(t, key, "chat_send", { grant: code, text: "hi" })).toMatchObject({ ok: true });
    // Giving again replaces it; revoking it from the app ends it.
    await run(t, ada, "grant.give", { connection: conn, permissions: ["view"], hours: 1 }, code);
    expect((await tool(t, key, "account_view")).grants).toEqual([expect.objectContaining({ permissions: ["view"] })]);
    const live = (await t.withIdentity(ada).query(api.grants.mine, {})).connections[0].grants[0].id;
    await run(t, ada, "grant.revoke", { grant: live });
    expect((await tool(t, key, "room_view", { grant: code })).refused).toMatch(/holds no grant/);
  });
});

