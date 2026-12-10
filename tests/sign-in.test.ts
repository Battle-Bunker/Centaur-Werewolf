// @vitest-environment edge-runtime
/**
 * The sign-in gate and the binding of a seat to a person, through the real server functions (convex-test):
 * `commands:run` (the dispatcher), the per-viewer queries in convex/rooms.ts, and the assistants' credentials.
 */
import { backend } from "./backend";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import { accountName, isAccountNameOf } from "../convex/identity";

const SIGNED_OUT = /Sign in to play/;
const DEV_TOKEN = "dev-token-0123456789abcdef";
// People as Google describes them: `subject` is the Google account id (tests/backend.ts signs them in).
const ada = { subject: "google-ada", name: "Ada Lovelace", picture: "https://example.test/ada.png", email: "ada@example.test" };
const bo = { subject: "google-bo", name: "Bo" };

const env = (site: string, bypass?: string) => {
  process.env.CONVEX_SITE_URL = site;
  if (bypass === undefined) delete process.env.AUTH_DEV_BYPASS; else process.env.AUTH_DEV_BYPASS = bypass;
};
beforeEach(() => env("https://example-deployment.convex.site"));
afterEach(() => env("https://example-deployment.convex.site"));

/** Opens a table. `_was` is only a reader's note of who is opening it: a name is never sent, the account's is used. */
const create = async (as: { mutation: ReturnType<typeof backend>["mutation"] }, _was?: string) =>
  ((await as.mutation(api.commands.run, { id: "room.create", args: {} })) as { code: string }).code;

describe("the sign-in gate", () => {
  test("a signed-out caller can do nothing through the dispatcher", async () => {
    const t = backend();
    const code = await create(t.withIdentity(ada), "Ada");
    await expect(t.mutation(api.commands.run, { id: "room.create", args: {} })).rejects.toThrow(SIGNED_OUT);
    await expect(t.mutation(api.commands.run, { id: "room.join", args: { code } })).rejects.toThrow(SIGNED_OUT);
    await expect(t.mutation(api.commands.run, { id: "chat.send", code, args: { text: "hello" } })).rejects.toThrow(SIGNED_OUT);
    await expect(t.mutation(api.commands.run, { id: "presence.heartbeat", code, args: {} })).rejects.toThrow(SIGNED_OUT);
    await expect(t.mutation(api.commands.run, { id: "connect.createKey", code, args: { scopes: ["grants:request"], label: "x" } })).rejects.toThrow(SIGNED_OUT);
    // The video call's token is a command like any other: no signed-in person, no token.
    await expect(t.mutation(api.commands.run, { id: "media.join", code, args: {} })).rejects.toThrow(SIGNED_OUT);
    await expect(t.mutation(api.commands.run, { id: "connect.approve", code, args: { request: "cwq_x", scopes: ["grants:request"], completion: "c".repeat(43) } })).rejects.toThrow(SIGNED_OUT);
    await expect(t.mutation(api.commands.run, { id: "connect.deny", code, args: { request: "cwq_x", completion: "c".repeat(43) } })).rejects.toThrow(SIGNED_OUT);
    expect(await t.run(ctx => ctx.db.query("players").collect())).toHaveLength(1);
  });

  test("a signed-out caller is served no room, no list of rooms and no connect request", async () => {
    const t = backend();
    const code = await create(t.withIdentity(ada), "Ada");
    await expect(t.query(api.rooms.view, { code })).rejects.toThrow(SIGNED_OUT);
    await expect(t.query(api.rooms.mine, {})).rejects.toThrow(SIGNED_OUT);
    await expect(t.query(api.rooms.connectRequest, { request: "cwq_x" })).rejects.toThrow(SIGNED_OUT);
  });

  test("a token claims nothing where the development bypass is off", async () => {
    const t = backend();
    await expect(t.mutation(api.commands.run, { id: "room.create", token: DEV_TOKEN, args: {} })).rejects.toThrow(SIGNED_OUT);
    await expect(t.query(api.rooms.mine, { token: DEV_TOKEN })).rejects.toThrow(SIGNED_OUT);
    expect((await t.query(api.identity.status, {})).devBypass).toBe(false);
  });

  test("the bypass variable alone does not open a cloud deployment", async () => {
    env("https://example-deployment.convex.site", "1");
    const t = backend();
    expect((await t.query(api.identity.status, {})).devBypass).toBe(false);
    await expect(t.mutation(api.commands.run, { id: "room.create", token: DEV_TOKEN, args: {} })).rejects.toThrow(SIGNED_OUT);
  });

  test("on a local backend with the bypass on, a token is a development user", async () => {
    env("http://127.0.0.1:3211", "1");
    const t = backend();
    expect((await t.query(api.identity.status, {})).devBypass).toBe(true);
    const { code } = (await t.mutation(api.commands.run, { id: "room.create", token: DEV_TOKEN, args: {} })) as { code: string };
    expect((await t.query(api.rooms.view, { code, token: DEV_TOKEN }))!.me!.name).toBe("Dev 1");
    expect((await t.run(ctx => ctx.db.query("players").collect()))[0].user).toBe(`dev:${DEV_TOKEN}`);
    // Too short to be a secret: refused. A local backend without the variable: refused.
    await expect(t.mutation(api.commands.run, { id: "room.create", token: "short", args: {} })).rejects.toThrow(SIGNED_OUT);
    env("http://127.0.0.1:3211");
    await expect(t.mutation(api.commands.run, { id: "room.create", token: DEV_TOKEN, args: {} })).rejects.toThrow(SIGNED_OUT);
  });
});

describe("a seat belongs to the signed-in person", () => {
  test("creating and joining bind the player to the user, under the account's whole name", async () => {
    const t = backend();
    const asAda = t.withIdentity(ada), asBo = t.withIdentity(bo);
    const code = await create(asAda);
    await asBo.mutation(api.commands.run, { id: "room.join", args: { code } });
    const players = await t.run(ctx => ctx.db.query("players").collect());
    expect(players.map(p => [p.user, p.name, p.image])).toEqual([[await t.userId(ada), "Ada Lovelace", ada.picture], [await t.userId(bo), "Bo", undefined]]);
    const adaView = (await asAda.query(api.rooms.view, { code }))!, boView = (await asBo.query(api.rooms.view, { code }))!;
    expect(adaView.me!.name).toBe("Ada Lovelace");
    expect(adaView.context.host).toBe(true);
    expect(boView.me!.name).toBe("Bo");
    expect(boView.context.host).toBe(false);
  });

  test("the same person joining again keeps one seat; another person cannot take it", async () => {
    const t = backend();
    const asAda = t.withIdentity(ada), asBo = t.withIdentity(bo);
    const code = await create(asAda);
    await asAda.mutation(api.commands.run, { id: "room.join", args: { code } });
    expect(await t.run(ctx => ctx.db.query("players").collect())).toHaveLength(1);
    // Bo is signed in but has no seat here: he sees the room as a visitor and cannot act in it.
    expect((await asBo.query(api.rooms.view, { code }))!.me).toBeNull();
    await expect(asBo.mutation(api.commands.run, { id: "room.addBot", code, args: {} })).rejects.toThrow();
    expect((await asAda.query(api.rooms.mine, {})).map(r => r.code)).toEqual([code]);
    expect(await asBo.query(api.rooms.mine, {})).toEqual([]);
  });

  test("no view carries anyone's email address or user id", async () => {
    const t = backend();
    const asAda = t.withIdentity(ada), asBo = t.withIdentity(bo);
    const code = await create(asAda);
    await asBo.mutation(api.commands.run, { id: "room.join", args: { code } });
    for (const seen of [await asBo.query(api.rooms.view, { code }), await asAda.query(api.rooms.view, { code }), await asBo.query(api.rooms.mine, {})]) {
      const text = JSON.stringify(seen);
      expect(text).not.toContain("ada@example.test");
      expect(text).not.toContain("google-ada");
      for (const who of [ada, bo]) expect(text).not.toContain(await t.userId(who));
    }
    expect((await asBo.query(api.rooms.view, { code }))!.players[0]).toMatchObject({ name: "Ada Lovelace", image: ada.picture });
  });
});

describe("assistants' credentials", () => {
  const sha256 = async (text: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), b => b.toString(16).padStart(2, "0")).join("");

  test("a signed-in person can make a key, and it resolves to their account with the chosen permissions", async () => {
    const t = backend();
    const asAda = t.withIdentity(ada);
    await expect(asAda.mutation(api.commands.run, { id: "connect.createKey", args: { scopes: ["grants:request", "rooms:everything"], label: "my assistant" } })).rejects.toThrow(/scopes/);
    const { key } = (await asAda.mutation(api.commands.run, { id: "connect.createKey", args: { scopes: ["grants:request", "rooms:list"], label: "my assistant" } })) as { key: string };
    expect(key).toMatch(/^cwk_/);
    expect(await t.query(internal.mcpAuth.resolve, { tokenHash: await sha256(key) })).toMatchObject({ user: await t.userId(ada), userName: "Ada Lovelace", scopes: ["grants:request", "rooms:list"] });
  });

  test("only the signed-in person can approve an OAuth request, for their own account and no more than was asked", async () => {
    const t = backend();
    const asAda = t.withIdentity(ada);
    const request = "cwq_request-key-0123456789abcdef";
    await t.mutation(internal.mcpAuth.startRequest, { keyHash: await sha256(request), clientId: "cwo_x", clientName: "A client", redirectUri: "https://client.test/cb", challenge: "c".repeat(43), scopes: ["grants:request", "rooms:list"] });
    const answer = { request, scopes: ["grants:request", "rooms:create"], completion: "s".repeat(43) };
    await expect(t.mutation(api.commands.run, { id: "connect.approve", args: answer })).rejects.toThrow(SIGNED_OUT);
    expect((await asAda.query(api.rooms.connectRequest, { request }))!.status).toBe("pending");
    await asAda.mutation(api.commands.run, { id: "connect.approve", args: answer });
    expect((await asAda.query(api.rooms.connectRequest, { request }))!.status).toBe("approved");
    const row = await t.run(async ctx => (await ctx.db.query("oauthRequests").collect())[0]);
    expect(row).toMatchObject({ user: await t.userId(ada), granted: ["grants:request"] });
  });

  test("a credential from before account connections (bound to one seat) no longer works", async () => {
    const t = backend();
    const tokenHash = await sha256("cwk_old");
    await t.run(async ctx => {
      const room = await ctx.db.insert("rooms", { code: "OLDY", phase: "lobby", round: 0, settings: { deck: [], centerCount: 3, duskSeconds: 20, turnSeconds: 12, daySeconds: 300 } });
      const player = await ctx.db.insert("players", { room, token: "an-old-browser-token-0123456789", name: "Old", bot: false });
      await ctx.db.patch(room, { host: player });
      await ctx.db.insert("credentials", { tokenHash, player, room, permission: "act", label: "old", kind: "key", expiresAt: Date.now() + 86_400_000 });
    });
    expect(await t.query(internal.mcpAuth.resolve, { tokenHash })).toBeNull();
    // The old browser token claims nothing either, and the room can be cleared away.
    await expect(t.query(api.rooms.mine, { token: "an-old-browser-token-0123456789" })).rejects.toThrow(SIGNED_OUT);
    expect(await t.mutation(internal.identity.removeLegacyRooms, {})).toEqual({ removed: 1 });
    expect(await t.run(async ctx => [(await ctx.db.query("rooms").collect()).length, (await ctx.db.query("players").collect()).length, (await ctx.db.query("credentials").collect()).length])).toEqual([0, 0, 0]);
  });

  test("clearing old rooms leaves rooms that belong to signed-in people", async () => {
    const t = backend();
    await create(t.withIdentity(ada), "Ada");
    expect(await t.mutation(internal.identity.removeLegacyRooms, {})).toEqual({ removed: 0 });
    expect(await t.run(ctx => ctx.db.query("rooms").collect())).toHaveLength(1);
  });
});

describe("presets belong to the signed-in person", () => {
  test("no presets, and no preset command, without sign-in", async () => {
    const t = backend();
    const code = await create(t.withIdentity(ada), "Ada");
    await expect(t.query(api.presets.list, { code })).rejects.toThrow(SIGNED_OUT);
    await expect(t.mutation(api.commands.run, { id: "preset.save", code, args: { name: "Mine" } })).rejects.toThrow(SIGNED_OUT);
    await expect(t.mutation(api.commands.run, { id: "preset.load", code, args: { preset: "builtin:recommended" } })).rejects.toThrow(SIGNED_OUT);
    await expect(t.mutation(api.presets.claimLegacy, { legacy: "an-old-browser-token-0123456789" })).rejects.toThrow(SIGNED_OUT);
  });

  test("a preset follows its person to another table and is nobody else's", async () => {
    const t = backend();
    const asAda = t.withIdentity(ada), asBo = t.withIdentity(bo);
    const one = await create(asAda, "Ada"), two = await create(asAda, "Ada");
    await asBo.mutation(api.commands.run, { id: "room.join", args: { code: one } });
    const { id } = (await asAda.mutation(api.commands.run, { id: "preset.save", code: one, args: { name: "Friday night" } })) as { id: string };
    expect((await t.run(ctx => ctx.db.query("presets").collect()))[0].owner).toBe(await t.userId(ada));
    expect((await asAda.query(api.presets.list, { code: two }))!.mine.map(p => p.name)).toEqual(["Friday night"]);
    expect((await asBo.query(api.presets.list, { code: one }))!.mine).toEqual([]);
    await expect(asBo.mutation(api.commands.run, { id: "preset.delete", code: one, args: { preset: id } })).rejects.toThrow(/not one of your presets/);
  });

  test("presets saved before sign-in are claimed once with the browser's old token", async () => {
    const t = backend();
    const asAda = t.withIdentity(ada), asBo = t.withIdentity(bo);
    const code = await create(asAda, "Ada");
    await asAda.mutation(api.commands.run, { id: "preset.save", code, args: { name: "Friday night" } });
    const legacy = "an-old-browser-token-0123456789";
    await t.run(async ctx => {
      for (const name of ["Friday night", "Old favourite"]) await ctx.db.insert("presets", { owner: `browser:${legacy}`, name, version: 1, config: { deck: [], centerCount: 3 }, updatedAt: 1 });
    });
    // Someone who does not hold the token gets nothing; too short to be a token gets nothing.
    expect(await asBo.mutation(api.presets.claimLegacy, { legacy: "some-other-token-0123456789abcd" })).toEqual({ claimed: 0 });
    expect(await asAda.mutation(api.presets.claimLegacy, { legacy: "short" })).toEqual({ claimed: 0 });
    expect(await asAda.mutation(api.presets.claimLegacy, { legacy })).toEqual({ claimed: 2 });
    expect((await asAda.query(api.presets.list, { code }))!.mine.map(p => p.name).sort()).toEqual(["Friday night", "Friday night 2", "Old favourite"]);
    expect(await asAda.mutation(api.presets.claimLegacy, { legacy })).toEqual({ claimed: 0 });
    const adaId = await t.userId(ada);
    expect((await t.run(ctx => ctx.db.query("presets").collect())).every(p => p.owner === adaId)).toBe(true);
  });
});

describe("a player's name is their account's display name", () => {
  const names = (t: ReturnType<typeof backend>) => t.run(async ctx => (await ctx.db.query("players").collect()).map(p => p.name));
  const kim = { subject: "u-kim-1", name: "Sam Kim", email: "zed.zebra@example.test" };

  test("the whole display name, unshortened; a number only for an identical name; never the email", () => {
    expect(accountName({ id: "u1", name: "Sam Okafor" }, [])).toBe("Sam Okafor");
    expect(accountName({ id: "u2", name: "Sam Keller" }, ["Sam Okafor"])).toBe("Sam Keller");
    expect(accountName({ id: "u3", name: "Sam Kim" }, ["Sam Kim"])).toBe("Sam Kim 2");
    expect(accountName({ id: "u4", name: "Sam Kim" }, ["Sam Kim", "Sam Kim 2"])).toBe("Sam Kim 3");
    // Identical means identical: another spelling is another name.
    expect(accountName({ id: "u5", name: "sam kim" }, ["Sam Kim"])).toBe("sam kim");
    expect(accountName({ id: "u6", name: "  Mary   Jane  Watson-Parker " }, [])).toBe("Mary Jane Watson-Parker");
    expect(accountName({ id: "u7", name: "Dr. María-José Carreño Quiñones de la Vega" }, [])).toBe("Dr. María-José Carreño Quiñones de la Vega");
    expect(accountName({ id: "u8" }, [])).toBe("Player");
    expect(accountName({ id: "u9", name: "   " }, ["Player"])).toBe("Player 2");
    expect(accountName({ id: "dev:abc" }, [])).toBe("Dev 1");
    expect(accountName({ id: "dev:def" }, ["Dev 1"])).toBe("Dev 2");
    expect(accountName({ id: "dev:ghi", name: "Ann" }, ["Dev 1"])).toBe("Ann");
    expect(isAccountNameOf({ id: "u3", name: "Sam Kim" }, "Sam Kim 2")).toBe(true);
    expect(isAccountNameOf({ id: "u3", name: "Sam Kim" }, "Sam")).toBe(false);
    expect(isAccountNameOf({ id: "u3", name: "Sam Kim" }, "Sam Kim Jr")).toBe(false);
  });

  test("people are seated under their full names; identical names get a number, stably", async () => {
    const t = backend();
    const kim1 = t.withIdentity(kim), kim2 = t.withIdentity({ subject: "u-kim-2", name: "Sam Kim" });
    const keller = t.withIdentity({ subject: "u-keller", name: "Sam Keller" }), nameless = t.withIdentity({ subject: "u-none", email: "quentin@example.test" });
    const code = await create(kim1);
    for (const as of [kim2, keller, nameless]) await as.mutation(api.commands.run, { id: "room.join", args: { code } });
    expect(await names(t)).toEqual(["Sam Kim", "Sam Kim 2", "Sam Keller", "Player"]);
    expect(JSON.stringify(await names(t))).not.toMatch(/zed|quentin/i);
    // Stable: coming back, acting, or the first Sam Kim leaving changes nobody's name.
    await kim2.mutation(api.commands.run, { id: "room.join", args: { code } });
    await kim2.mutation(api.commands.run, { id: "presence.heartbeat", code, args: {} });
    await keller.mutation(api.commands.run, { id: "room.leave", code, args: {} });
    expect(await names(t)).toEqual(["Sam Kim", "Sam Kim 2", "Player"]);
  });

  test("nobody can set a name: there is no rename command, and create and join take none", async () => {
    const t = backend();
    const asAda = t.withIdentity(ada), asBo = t.withIdentity(bo);
    const code = await create(asAda);
    await expect(asAda.mutation(api.commands.run, { id: "room.rename", code, args: { name: "The Countess" } })).rejects.toThrow(/Unknown command/);
    await expect(asBo.mutation(api.commands.run, { id: "room.join", args: { code, name: "Bo the Bold" } })).rejects.toThrow();
    await expect(asBo.mutation(api.commands.run, { id: "room.create", args: { name: "Bo the Bold" } })).rejects.toThrow();
    // `devName` names a development user only: with a real account it changes nothing.
    await asBo.mutation(api.commands.run, { id: "room.join", devName: "Bo the Bold", args: { code } });
    expect(await names(t)).toEqual(["Ada Lovelace", "Bo"]);
  });

  test("a seat with a chosen or shortened name from before is brought back to the account's, between games only", async () => {
    const t = backend();
    const asAda = t.withIdentity(ada), asBo = t.withIdentity(bo);
    const code = await create(asAda);
    await asBo.mutation(api.commands.run, { id: "room.join", args: { code } });
    const setName = (i: number, name: string) => t.run(async ctx => { const p = (await ctx.db.query("players").collect())[i]; await ctx.db.patch(p._id, { name }); });
    await setName(0, "Ada"); await setName(1, "Night Owl");
    await asAda.mutation(api.commands.run, { id: "presence.heartbeat", code, args: {} });
    expect(await names(t)).toEqual(["Ada Lovelace", "Night Owl"]);
    // Bo's is left alone while a game is in progress, and corrected once it is over.
    await asAda.mutation(api.commands.run, { id: "room.addBot", code, args: {} });
    await asAda.mutation(api.commands.run, { id: "game.start", code, args: {} });
    await asBo.mutation(api.commands.run, { id: "presence.heartbeat", code, args: {} });
    expect((await names(t))[1]).toBe("Night Owl");
    await t.run(async ctx => { const room = (await ctx.db.query("rooms").collect())[0]; await ctx.db.patch(room._id, { phase: "ended" }); });
    await asBo.mutation(api.commands.run, { id: "presence.heartbeat", code, args: {} });
    expect((await names(t))[1]).toBe("Bo");
  });

  test("a display name changed on the account is picked up at the table", async () => {
    const t = backend();
    const code = await create(t.withIdentity(ada));
    await t.withIdentity({ ...ada, name: "Ada King" }).mutation(api.commands.run, { id: "presence.heartbeat", code, args: {} });
    expect(await names(t)).toEqual(["Ada King"]);
  });

  test("development users are Dev 1, Dev 2, or what their script names them", async () => {
    env("http://127.0.0.1:3211", "1");
    const t = backend();
    const { code } = (await t.mutation(api.commands.run, { id: "room.create", token: "dev-token-aaaaaaaaaaaaaaaa", args: {} })) as { code: string };
    await t.mutation(api.commands.run, { id: "room.join", token: "dev-token-bbbbbbbbbbbbbbbb", args: { code } });
    await t.mutation(api.commands.run, { id: "room.join", token: "dev-token-cccccccccccccccc", devName: "Cy", args: { code } });
    // Their later calls carry no name, and their names stay.
    await t.mutation(api.commands.run, { id: "presence.heartbeat", token: "dev-token-cccccccccccccccc", code, args: {} });
    expect(await names(t)).toEqual(["Dev 1", "Dev 2", "Cy"]);
  });
});

describe("sessions (Convex Auth)", () => {
  test("signing out ends the session at once: the same token is then nobody", async () => {
    const t = backend();
    const asAda = t.withIdentity(ada);
    const code = await create(asAda);
    expect(await asAda.query(api.userAuth.isAuthenticated, {})).toBe(true);
    await asAda.mutation(api.userAuth.signOut, { refreshToken: await t.refreshToken(ada) });
    await expect(asAda.mutation(api.commands.run, { id: "presence.heartbeat", code, args: {} })).rejects.toThrow(SIGNED_OUT);
    await expect(asAda.query(api.rooms.view, { code })).rejects.toThrow(SIGNED_OUT);
    expect(await asAda.query(api.users.me, {})).toBeNull();
  });

  test("a token that names no session is nobody", async () => {
    const t = backend();
    const code = await create(t.withIdentity(ada));
    const forged = t.withToken({ subject: "not-a-session", name: "Ada Lovelace" });
    await expect(forged.mutation(api.commands.run, { id: "room.create", args: {} })).rejects.toThrow(SIGNED_OUT);
    await expect(forged.query(api.rooms.view, { code })).rejects.toThrow(SIGNED_OUT);
    // Nor does a user id pass for a session.
    await expect(t.withToken({ subject: await t.userId(ada) }).query(api.rooms.mine, {})).rejects.toThrow(SIGNED_OUT);
  });

  test("a person's row holds their name and picture and no email address", async () => {
    const t = backend();
    await create(t.withIdentity(ada));
    const rows = await t.run(ctx => ctx.db.query("users").collect());
    expect(rows.map(({ name, image }) => ({ name, image }))).toEqual([{ name: "Ada Lovelace", image: ada.picture }]);
    expect(JSON.stringify(rows)).not.toContain("example.test/ada@");
    expect(JSON.stringify(rows)).not.toContain(ada.email);
    expect(await t.withIdentity(ada).query(api.users.me, {})).toEqual({ name: "Ada Lovelace", image: ada.picture });
  });
});

describe("moving from Better Auth", () => {
  // What a person had under Better Auth: a seat (host of a room that loaded their preset) and saved presets.
  const before = async (t: ReturnType<typeof backend>, oldId: string) => t.run(async ctx => {
    const room = await ctx.db.insert("rooms", { code: "OLDR", phase: "lobby", round: 0, settings: { deck: [], centerCount: 3, duskSeconds: 20, turnSeconds: 12, daySeconds: 300 }, preset: { name: "Friday night", source: "mine", by: oldId, loaded: "{}" } });
    const player = await ctx.db.insert("players", { room, user: oldId, name: "Ada Lovelace", bot: false });
    await ctx.db.patch(room, { host: player });
    for (const name of ["Friday night", "Old favourite"]) await ctx.db.insert("presets", { owner: oldId, name, version: 1, config: { deck: [], centerCount: 3 }, updatedAt: 1 });
  });

  test("on first sign-in, a person's presets and seats follow their Google account to the new user id", async () => {
    const t = backend();
    await before(t, "old-ada");
    await t.legacyAccount({ providerId: "google", accountId: ada.subject, userId: "old-ada" });
    const asAda = t.withIdentity(ada), adaId = await t.userId(ada);
    expect((await asAda.query(api.rooms.mine, {})).map(r => [r.code, r.host])).toEqual([["OLDR", true]]);
    const view = (await asAda.query(api.rooms.view, { code: "OLDR" }))!;
    expect(view.me!.name).toBe("Ada Lovelace");
    expect((await asAda.query(api.presets.list, { code: "OLDR" }))!.mine.map(p => p.name)).toEqual(["Friday night", "Old favourite"]);
    const rows = await t.run(async ctx => ({ users: await ctx.db.query("users").collect(), rooms: await ctx.db.query("rooms").collect(), presets: await ctx.db.query("presets").collect() }));
    expect(rows.users[0].movedFrom).toBe("old-ada");
    expect(rows.rooms[0].preset!.by).toBe(adaId);
    expect(rows.presets.every(p => p.owner === adaId)).toBe(true);
  });

  test("an assistant connected to the old account, and its grant, keep working", async () => {
    const t = backend();
    await before(t, "old-ada");
    const tokenHash = "a".repeat(64);
    await t.run(async ctx => {
      const room = (await ctx.db.query("rooms").collect())[0], player = (await ctx.db.query("players").collect())[0];
      const credential = await ctx.db.insert("credentials", { tokenHash, user: "old-ada", userName: "Ada Lovelace", scopes: ["grants:request"], label: "my assistant", kind: "key", expiresAt: Date.now() + 86_400_000 });
      await ctx.db.insert("grants", { requestHash: "r".repeat(64), credential, user: "old-ada", room: room._id, asked: ["view"], status: "issued", requestExpiresAt: Date.now() + 600_000, player: player._id, permissions: ["view"], expiresAt: Date.now() + 3_600_000, codeHash: "c".repeat(64) });
    });
    await t.legacyAccount({ providerId: "google", accountId: ada.subject, userId: "old-ada" });
    const adaId = await t.userId(ada);
    expect(await t.query(internal.mcpAuth.resolve, { tokenHash })).toMatchObject({ user: adaId });
    expect((await t.run(ctx => ctx.db.query("grants").collect())).map(g => g.user)).toEqual([adaId]);
  });

  test("the match is the Google account id and nothing else", async () => {
    const t = backend();
    await before(t, "old-ada");
    // Same name, same email, but another Google account; and an account of another kind with the same id.
    await t.legacyAccount({ providerId: "google", accountId: "google-somebody-else", userId: "old-ada" });
    await t.legacyAccount({ providerId: "credential", accountId: ada.subject, userId: "old-ada" });
    const asAda = t.withIdentity(ada);
    expect(await asAda.query(api.rooms.mine, {})).toEqual([]);
    expect((await t.run(ctx => ctx.db.query("presets").collect())).every(p => p.owner === "old-ada")).toBe(true);
    expect((await t.run(ctx => ctx.db.query("users").collect()))[0].movedFrom).toBeUndefined();
  });

  test("someone new, and someone signing in again, move nothing", async () => {
    const t = backend();
    await before(t, "old-ada");
    await t.legacyAccount({ providerId: "google", accountId: ada.subject, userId: "old-ada" });
    expect(await t.withIdentity(bo).query(api.rooms.mine, {})).toEqual([]);
    const asAda = t.withIdentity(ada);
    await asAda.mutation(api.commands.run, { id: "preset.save", code: "OLDR", args: { name: "New one" } });
    // Ada again, with a changed name: the same user, nothing re-keyed twice.
    const again = t.withIdentity({ ...ada, name: "Ada King" });
    expect((await again.query(api.presets.list, { code: "OLDR" }))!.mine.map(p => p.name)).toEqual(["Friday night", "New one", "Old favourite"]);
    expect(await t.run(ctx => ctx.db.query("users").collect())).toHaveLength(2);
  });
});
