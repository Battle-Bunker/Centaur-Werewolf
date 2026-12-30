// @vitest-environment edge-runtime
/**
 * AI players (convex/ai.ts, shared/ai.ts): the turn contract, the day as one live conversation, validation
 * through the dispatcher, and that a request holds nothing beyond the seat's own view. Through the real server
 * functions (convex-test), with decisions supplied by the test in place of a model.
 */
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { ROLE } from "../shared/roles";
import { AI_LIMITS, aiName, askedBy, buildRequest, commandsFor, extractJson, parseDecision, spokenSeconds, tableDigest, tableSense } from "../shared/ai";
import { memberLayer, openCore, playerPrompt } from "../shared/aiPrompt";
import { GAME_RULES } from "../convex/agent";
import { callModel } from "../convex/aiModel";

const modules = import.meta.glob("../convex/**/*.ts");
const ada = { subject: "user-ada", name: "Ada Lovelace" };
const DECK = ["werewolf", "werewolf", "sage", "centaur", "centaur", "rustler", "chiron", "chiron"]; // 5 seats + 3 centre

beforeEach(() => { process.env.CONVEX_SITE_URL = "https://example-deployment.convex.site"; delete process.env.ANTHROPIC_API_KEY; });
afterEach(() => { delete process.env.ANTHROPIC_API_KEY; });

type T = ReturnType<typeof convexTest>;
const host = (t: T) => t.withIdentity(ada);
const cmd = (t: T, code: string | undefined, id: string, args: Record<string, unknown> = {}) => host(t).mutation(api.commands.run, { id, code, args });

/** A play-test table with `n` AI players, the host sitting out, a runner connected, and the deck set. */
async function aiTable(t: T, n = 5, deck = DECK, playtest = false) {
  const { code } = (await cmd(t, undefined, "room.create", playtest ? { playtest: true } : {})) as { code: string };
  await cmd(t, code, "room.sitOut", { out: true });
  await cmd(t, code, "ai.connectRunner");
  for (let i = 0; i < n; i++) await cmd(t, code, "room.addAI");
  const room = await t.run(ctx => ctx.db.query("rooms").withIndex("code", q => q.eq("code", code)).unique());
  await t.run(ctx => ctx.db.patch(room!._id, { settings: { ...room!.settings, deck } }));
  return { code, room: room!._id };
}
const turns = (t: T, room: Id<"rooms">) => t.run(ctx => ctx.db.query("aiTurns").collect()).then(xs => xs.filter(x => x.room === room));
const roomOf = (t: T, room: Id<"rooms">) => t.run(ctx => ctx.db.get(room));
const messages = (t: T) => t.run(ctx => ctx.db.query("messages").collect());

/** Claims every pending turn of a room and builds each request from the seat's own view, as the runner endpoint does. */
async function claimAll(t: T, room: Id<"rooms">, conversation = false) {
  const claimed = await t.mutation(internal.ai.claim, { rooms: [room], by: "test" });
  return Promise.all(claimed.map(async c => {
    const view = await t.query(internal.agent.view, { player: c.player, code: c.code, now: Date.now() });
    return { ...c, request: buildRequest({ kind: c.kind, view: { ...view!, powers: c.powers }, rulesText: GAME_RULES, notes: c.notes, chatSeen: c.chatSeen, quiet: c.quiet, draft: c.draft, ...(conversation ? { conversation: c.prior } : {}) }) };
  }));
}

/** Night over: every AI seat plans nothing. */
async function toDay(t: T, code: string, room: Id<"rooms">) {
  await cmd(t, code, "game.start");
  for (const c of await claimAll(t, room)) await t.mutation(internal.ai.answer, { turn: c.turn, answer: '{"notes":"","rules":[]}', chatSeen: 0 });
}
/** Runs the floor offer that is scheduled, whenever it is due. */
async function offer(t: T, room: Id<"rooms">) {
  const st = (await t.run(ctx => ctx.db.query("aiState").collect())).find(x => x.room === room);
  if (st?.tickAt) await t.mutation(internal.ai.tick, { room, round: 1, at: st.tickAt });
}
/** The seat that has the floor next, with its request. */
async function next(t: T, room: Id<"rooms">, conversation = false) { await offer(t, room); return claimAll(t, room, conversation); }
type Claimed = Awaited<ReturnType<typeof claimAll>>[number];
const reply = (t: T, c: Claimed, say: string, ready = false, lean: number | null = null) => t.mutation(internal.ai.answer, { turn: c.turn, answer: JSON.stringify({ notes: `said ${say}`, say, ready, lean }), chatSeen: c.request.chatCount, sent: c.request.user, reply: JSON.stringify({ say }), seatBlock: c.request.seatBlock });
/** Every floor held so far is now too old to keep. */
const age = (t: T, room: Id<"rooms">) => t.run(async ctx => { for (const x of await ctx.db.query("aiTurns").collect()) if (x.room === room) await ctx.db.patch(x._id, { createdAt: x.createdAt - AI_LIMITS.floorMs - 1 }); });

describe("the contract", () => {
  test("answers are found in prose or fences and validated per kind", () => {
    expect(extractJson('Here: ```json\n{"notes":"n","vote":2}\n``` done')).toEqual({ notes: "n", vote: 2 });
    expect(extractJson('I think {"say":"a } b","ready":true} ok')).toEqual({ say: "a } b", ready: true });
    expect(parseDecision("vote", '{"notes":"x","vote":3}')).toMatchObject({ vote: 3 });
    expect(() => parseDecision("vote", '{"notes":"x"}')).toThrow(/invalid vote answer/);
    expect(() => parseDecision("speak", "no json here")).toThrow(/no JSON/);
  });

  test("a decision becomes registry commands: a pass posts nothing, unknown powers are dropped", () => {
    expect(commandsFor("speak", parseDecision("speak", '{"notes":"","say":"","ready":true,"lean":1}'))).toEqual({ now: [], ready: true, lean: 1 });
    const s = commandsFor("speak", parseDecision("speak", '{"notes":"","say":"I am the Sage","ready":false,"lean":null,"power":{"command":"game.abandon","args":{}}}'));
    expect(s.now).toEqual([{ id: "chat.send", args: { text: "I am the Sage" } }]);
    const cut = commandsFor("speak", parseDecision("speak", '{"notes":"","say":"","power":{"command":"day.cutLine","args":{"seat":2}}}'));
    expect(cut.now).toEqual([{ id: "day.cutLine", args: { seat: 2 } }]);
    const p = commandsFor("plan", parseDecision("plan", '{"notes":"","rules":[{"step":"read","plan":{"branches":[],"otherwise":{"kind":"pick","targets":[{"k":"p","i":1}]}}}]}'));
    expect(p.now[0]).toMatchObject({ id: "night.planStep", args: { step: "read" } });
    expect(commandsFor("speak", parseDecision("speak", `{"notes":"","say":"${"x".repeat(900)}"}`)).now[0].args.text).toHaveLength(AI_LIMITS.sayMax);
  });

  test("the server driver's call: system prompt cached, text and cost read back (stub client)", async () => {
    const sent: unknown[] = [];
    const stub = { beta: { messages: { create: async (body: never) => { sent.push(body); return { content: [{ type: "thinking" }, { type: "text", text: '{"notes":"n","vote":1}' }], usage: { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 10000, cache_creation_input_tokens: 0 }, stop_reason: "end_turn" }; } } } };
    const out = await callModel(stub, { kind: "vote", system: "S", user: "U", promptVersion: "p", chatCount: 0 }, "strong");
    expect(out.text).toBe('{"notes":"n","vote":1}');
    expect(out.costUsd).toBeCloseTo((1000 * 4 + 500 * 20 + 10000 * 0.2) / 1e6);
    expect(sent[0]).toMatchObject({ system: [{ type: "text", text: "S", cache_control: { type: "ephemeral" } }], messages: [{ role: "user", content: "U" }] });
    // Conversation format: earlier turns as sent, the reply's blocks unchanged, a cache breakpoint on the newest message.
    const thinking = { type: "thinking", thinking: "", signature: "sig" };
    const conv = await callModel(stub, { kind: "vote", system: "S", user: "U2", promptVersion: "p", chatCount: 0, messages: [{ role: "user", content: "U1" }, { role: "assistant", content: [thinking, { type: "text", text: "{}" }] }, { role: "user", content: "U2" }] }, "strong");
    expect(sent[1]).toMatchObject({ messages: [{ role: "user", content: "U1" }, { role: "assistant", content: [thinking, { type: "text", text: "{}" }] }, { role: "user", content: [{ type: "text", text: "U2", cache_control: { type: "ephemeral" } }] }] });
    expect(conv.content).toEqual([{ type: "thinking" }, { type: "text", text: '{"notes":"n","vote":1}' }]);
    const refusing = { beta: { messages: { create: async () => ({ content: [], usage: {}, stop_reason: "refusal" }) } } };
    await expect(callModel(refusing, { kind: "vote", system: "S", user: "U", promptVersion: "p", chatCount: 0 }, "fast")).rejects.toThrow(/declined/);
  });
});

describe("adding AI players", () => {
  test("not offered without a driver: the reason names the missing key or runner", async () => {
    const t = convexTest(schema, modules);
    const { code } = (await cmd(t, undefined, "room.create")) as { code: string };
    await expect(cmd(t, code, "room.addAI")).rejects.toThrow(/AI players are not configured.*ANTHROPIC_API_KEY/);
    process.env.ANTHROPIC_API_KEY = "sk-test";
    await cmd(t, code, "room.addAI");
    const players = await t.run(ctx => ctx.db.query("players").collect());
    expect(players.filter(p => p.ai)).toHaveLength(1);
    expect(players.find(p => p.ai)!.ai!.addedBy).toBe(players.find(p => !p.ai)!._id);
  });

  test("AI seats are marked in the view; a host sitting out watches instead of taking a seat", async () => {
    const t = convexTest(schema, modules);
    const { code } = await aiTable(t);
    const v = await host(t).query(api.rooms.view, { code });
    expect(v!.players.filter((p: { ai: boolean }) => p.ai)).toHaveLength(5);
    expect(v!.context.players).toBe(5);
    await cmd(t, code, "game.start");
    const g = await host(t).query(api.rooms.view, { code });
    expect(g!.players).toHaveLength(5);
    expect(g!.players.every((p: { ai: boolean }) => p.ai)).toBe(true);
  });
});

describe("a game of AI players", () => {
  test("night: one PLAN turn each; a plan goes through the dispatcher's checks; ready seats end the night", async () => {
    const t = convexTest(schema, modules);
    const { code, room } = await aiTable(t, 5, DECK, true);
    const ids = (await t.run(ctx => ctx.db.query("players").collect())).filter(p => p.ai).map(p => p._id);
    await cmd(t, code, "setup.fixDeal", { seats: ids, cards: ["sage", "werewolf", "werewolf", "centaur", "rustler", "centaur", "chiron", "chiron"], nightSeed: 3 });
    await cmd(t, code, "game.start");
    const claimed = await claimAll(t, room);
    expect(claimed.map(c => c.kind)).toEqual(Array(5).fill("plan"));
    expect(new Set(claimed.map(c => c.request.system)).size).toBe(1); // identical for every seat: cacheable
    for (const c of claimed) {
      // An illegal rule (a target outside the table) is refused by the dispatcher, recorded, and the step stays random.
      const answer = c.request.user.includes('Step "read"') ? '{"notes":"n","rules":[{"step":"read","plan":{"branches":[],"otherwise":{"kind":"pick","targets":[{"k":"p","i":40}]}}}]}' : '{"notes":"n","rules":[]}';
      await t.mutation(internal.ai.answer, { turn: c.turn, answer, chatSeen: 0 });
    }
    const ts = await turns(t, room);
    expect(ts.filter(x => x.kind === "plan").every(x => x.status === "applied")).toBe(true);
    expect(ts.some(x => (x.errors ?? []).some(e => e.startsWith("night.planStep")))).toBe(true);
    expect((await roomOf(t, room))!.phase).toBe("day");
  });

  test("day: one seat has the floor, is heard at once, and the next speaker has heard it", async () => {
    const t = convexTest(schema, modules);
    const { code, room } = await aiTable(t);
    await toDay(t, code, room);
    const spoke: number[] = [];
    for (let k = 0; k < 12; k++) {
      const asked = await next(t, room);
      expect(asked.map(c => c.kind)).toEqual(["speak"]); // never two side by side
      for (let i = 0; i < k; i++) expect(asked[0].request.user).toContain(`message ${i}.`); // everything said so far
      expect(asked[0].seat).not.toBe(spoke[k - 1]);
      expect(asked[0].request.user).not.toMatch(/You may post|more speaking turn/);
      await reply(t, asked[0], `message ${k}.`);
      expect(await messages(t)).toHaveLength(k + 1); // heard the moment it is said
      spoke.push(asked[0].seat);
    }
    expect(new Set(spoke).size).toBeGreaterThan(2);
  });

  test("day: words composed before somebody else spoke are never heard; the seat decides again", async () => {
    const t = convexTest(schema, modules);
    const { code, room } = await aiTable(t);
    await toDay(t, code, room);
    const [slow] = await next(t, room);
    expect(await next(t, room)).toEqual([]); // it has the floor
    await age(t, room);
    await t.run(async ctx => { const st = (await ctx.db.query("aiState").collect())[0]; await ctx.db.patch(st._id, { tickAt: 1 }); });
    const [quick] = await next(t, room); // it kept the table waiting: somebody else may speak
    expect(quick.seat).not.toBe(slow.seat);
    await reply(t, quick, "Centre card two is the Sage.");
    await reply(t, slow, "I saw the Sage in the centre.", true, 1);
    expect((await messages(t)).map(m => m.text)).toEqual(["Centre card two is the Sage."]);
    const game = (await roomOf(t, room))!.game as { ready: boolean[] };
    expect(game.ready[slow.seat]).toBe(false); // its ready mark did not show either
    const [again] = await claimAll(t, room);
    expect(again.seat).toBe(slow.seat);
    expect(again.request.user).toContain('You were about to say: "I saw the Sage in the centre."');
    expect(again.request.user).toContain("Centre card two is the Sage.");
    await reply(t, again, "I saw it too.");
    expect((await messages(t)).map(m => m.text)).toEqual(["Centre card two is the Sage.", "I saw it too."]);
  });

  test("day: with a person seated, a message of theirs sends a composing AI back to listen, but cannot silence it for ever", async () => {
    const t = convexTest(schema, modules);
    const { code, room } = await aiTable(t, 4);
    await cmd(t, code, "room.sitOut", { out: false });
    await cmd(t, code, "game.start");
    for (const c of await claimAll(t, room)) await t.mutation(internal.ai.answer, { turn: c.turn, answer: '{"notes":"","rules":[]}', chatSeen: 0 });
    await t.mutation(internal.timers.nightEnds, { room, round: 1 });
    let [c] = await next(t, room);
    for (let k = 0; k <= AI_LIMITS.redrafts; k++) {
      await cmd(t, code, "chat.send", { text: `Ada ${k}` });
      await reply(t, c, `draft ${k}`);
      expect((await turns(t, room)).find(x => x._id === c.turn)!.status).toBe("answered"); // it waits out a human pause first
      await t.mutation(internal.ai.post, { turn: c.turn });
      if (k < AI_LIMITS.redrafts) { const again = await claimAll(t, room); expect(again[0].seat).toBe(c.seat); expect(again[0].request.user).toContain(`Ada ${k}`); c = again[0]; }
    }
    expect((await messages(t)).map(m => m.text)).toEqual(["Ada 0", "Ada 1", "Ada 2", `draft ${AI_LIMITS.redrafts}`]);
  });

  test("silence: each seat may break it once, then the vote opens; a missing vote is the seat's last lean", async () => {
    const t = convexTest(schema, modules);
    const { code, room } = await aiTable(t);
    await toDay(t, code, room);
    let quiet = 0, votes: Claimed[] = [];
    for (let k = 0; k < 40 && !votes.length; k++) {
      const asked = await next(t, room), [c] = asked;
      if (!c) continue;
      if (c.kind === "vote") { votes = asked; break; }
      if (c.request.user.includes("the table has gone quiet")) quiet++;
      await reply(t, c, k === 0 ? "I am the Sage." : "", false, c.seat === 1 ? 0 : 1);
    }
    expect(quiet).toBe(5);
    expect(await messages(t)).toHaveLength(1); // a pass shows nothing
    expect((await roomOf(t, room))!.phase).toBe("vote");
    expect(votes.map(c => c.kind)).toEqual(Array(5).fill("vote"));
    for (const c of votes.slice(0, 2)) await t.mutation(internal.ai.answer, { turn: c.turn, answer: `{"notes":"","vote":${c.seat === 0 ? 2 : 0}}`, chatSeen: 0 });
    await t.mutation(internal.ai.release, { room, round: 1, batch: (await turns(t, room)).find(x => x.kind === "vote")!.batch });
    await t.mutation(internal.timers.voteEnds, { room, round: 1 });
    expect((await roomOf(t, room))!.phase).toBe("ended");
    expect(((await roomOf(t, room))!.game as { forcedVotes: number[] }).forcedVotes).toEqual([]);
  });

  test("a seat that is ready is left alone unless it is named or a good deal is said; a turn nobody answers does not stop the talk", async () => {
    const t = convexTest(schema, modules);
    const { code, room } = await aiTable(t);
    await toDay(t, code, room);
    const [first] = await next(t, room);
    await reply(t, first, "", true);
    const [second] = await next(t, room);
    await reply(t, second, "Hello.");
    for (let k = 0; k < 3; k++) { const [c] = await next(t, room); expect(c.seat).not.toBe(first.seat); await reply(t, c, ""); }
    const [c] = await next(t, room); // only silence is left
    await reply(t, c, `What about you, seat ${first.seat}?`);
    let named = 0;
    for (let k = 0; k < 5; k++) { const [x] = await next(t, room); if (x.seat === first.seat) { named++; await t.mutation(internal.ai.expire, { turn: x.turn }); break; } await reply(t, x, ""); }
    expect(named).toBe(1);
    expect((await turns(t, room)).filter(x => x.seat === first.seat).at(-1)!.status).toBe("dropped");
    expect(await next(t, room)).toHaveLength(1);
  });

  test("conversation format: later turns send only what is new, after the seat's own earlier exchanges", async () => {
    const t = convexTest(schema, modules);
    const { code, room } = await aiTable(t);
    await cmd(t, code, "game.start");
    const plans = await claimAll(t, room, true);
    expect(plans[0].request.messages).toHaveLength(1);
    expect(plans[0].request.system).toContain("one conversation");
    expect(plans[0].request.user).not.toContain('"notes"');
    for (const c of plans) await t.mutation(internal.ai.answer, { turn: c.turn, answer: '{"rules":[]}', chatSeen: 0, sent: c.request.user, reply: [{ type: "text", text: '{"rules":[]}' }], seatBlock: c.request.seatBlock });
    const heard = new Map<number, Claimed>();
    let e: Claimed | undefined;
    for (let k = 0; k < 40 && !e; k++) {
      const [c] = await next(t, room, true);
      if (heard.has(c.seat)) { e = c; break; }
      expect(c.request.messages).toHaveLength(3); // plan sent, plan reply, this turn
      expect(c.request.messages![1]).toEqual({ role: "assistant", content: [{ type: "text", text: '{"rules":[]}' }] });
      // The seat block is sent again only when it changed (night results arrive after the plan; the deal is random).
      expect(c.request.user.includes("# You (updated)")).toBe(c.request.seatBlock !== plans.find(p => p.seat === c.seat)!.request.seatBlock);
      heard.set(c.seat, c);
      await reply(t, c, `hello from ${c.seat}`);
    }
    const d = heard.get(e!.seat)!, order = [...heard.keys()];
    expect(e!.request.messages).toHaveLength(5);
    expect(e!.request.user).not.toContain("# You"); // unchanged seat block is not sent again
    expect(e!.request.user).toContain(`hello from ${order.at(-1)}`);
    expect(e!.request.user).not.toContain(`hello from ${e!.seat}`); // its own message is in its own reply already
    expect(e!.request.system).toBe(d.request.system); // one cached prefix for the whole game
    expect(e!.request.messages!.slice(0, 3)).toEqual(d.request.messages!.slice(0, 2).concat([{ role: "user", content: d.request.user }])); // append-only
  });

  test("no leak: a seat's request is the same whatever the other seats and the centre hold", async () => {
    // Seat 0 holds a Chiron (no night action) in both deals; everything else is arranged differently.
    const dealA = ["chiron", "werewolf", "werewolf", "sage", "centaur", "rustler", "centaur", "chiron"];
    const dealB = ["chiron", "centaur", "sage", "werewolf", "rustler", "centaur", "werewolf", "chiron"];
    const requests: string[] = [];
    for (const cards of [dealA, dealB]) {
      const t = convexTest(schema, modules);
      const { code, room } = await aiTable(t, 5, DECK, true);
      const ids = (await t.run(ctx => ctx.db.query("players").collect())).filter(p => p.ai).map(p => p._id);
      await cmd(t, code, "setup.fixDeal", { seats: ids, cards, nightSeed: 7 });
      await cmd(t, code, "game.start");
      const c = (await claimAll(t, room)).find(x => x.seat === 0)!;
      // AI names are drawn at random: compare with each name replaced by its seat.
      const names = (await t.run(ctx => ctx.db.query("players").collect())).filter(p => p.ai).map(p => [p.name, `P${ids.indexOf(p._id)}`] as const);
      requests.push(names.reduce((x, [n, s]) => x.replaceAll(n, s), c.request.system + "\n" + c.request.user));
    }
    expect(requests[0]).toBe(requests[1]);
    expect(aiName([], () => 0)).not.toBe("");
    for (let i = 0; i < 30; i++) expect(Object.values(ROLE).map(r => r.name)).not.toContain(aiName([], n => i % n));
  });

  test("a seat that is cut off is asked nothing", async () => {
    const t = convexTest(schema, modules);
    const { code, room } = await aiTable(t);
    await cmd(t, code, "game.start");
    for (const c of await claimAll(t, room)) await t.mutation(internal.ai.answer, { turn: c.turn, answer: '{"notes":"","rules":[]}', chatSeen: 0 });
    const r = (await roomOf(t, room))!;
    const game = r.game as { seatEffects: unknown[] };
    game.seatEffects.push({ seat: 2, kind: "blackout", from: Date.now() - 1000, until: Date.now() + 60_000, by: 0, source: "hush" });
    await t.run(ctx => ctx.db.patch(room, { game }));
    const asked = new Set<number>();
    for (let k = 0; k < 12; k++) { const [c] = await next(t, room); asked.add(c.seat); await reply(t, c, `word ${k}`); }
    expect(asked.has(2)).toBe(false);
    expect((await turns(t, room)).some(x => x.seat === 2 && x.kind === "speak")).toBe(false);
  });

  test("the table digest is the same for every seat and names the deck's cards", async () => {
    const t = convexTest(schema, modules);
    const { code, room } = await aiTable(t);
    await cmd(t, code, "game.start");
    const ps = (await roomOf(t, room))!.game as { seats: Id<"players">[] };
    const digests = await Promise.all(ps.seats.map(async p => tableDigest((await t.query(internal.agent.view, { player: p, code, now: Date.now() }))!, GAME_RULES)));
    expect(new Set(digests).size).toBe(1);
    expect(digests[0]).toContain("Chiron");
  });
});

describe("talk as at a table", () => {
  const players = [{ seat: 0, name: "Moss" }, { seat: 1, name: "Rook" }, { seat: 2, name: "Pike" }];
  test("a question belongs to whoever it names; a name inside another word does not count", () => {
    expect(askedBy("I trust Moss. Rook, what did you see?", 2, players)).toEqual([1]);
    expect(askedBy("Mossy ground. Who is lying? Pike, I am.", 0, players)).toEqual([]);
    expect(askedBy("Seat 2, really?", 0, players)).toEqual([2]);
  });
  test("everyone sees who has spoken and who owes an answer", () => {
    const say = (seat: number, text: string) => ({ from: `${players[seat].name} (seat ${seat})`, seat, text, phase: "day" });
    const view = { players, chat: [say(0, "Rook, what are you?"), say(2, "Me first: Sage. Moss, and you?"), say(0, "Foal.")] };
    expect(tableSense(view)).toBe("Times spoken: Moss 2, Rook 0, Pike 1.\nAsked something and silent since: Rook (by Moss).");
  });
  test("a table clock ends the talk by speaking time, and named players sit down", async () => {
    const t = convexTest(schema, modules);
    const { code } = (await cmd(t, undefined, "room.create", { playtest: true })) as { code: string };
    await cmd(t, code, "room.sitOut", { out: true });
    await cmd(t, code, "ai.connectRunner", { talkSeconds: 30, names: ["Nellie", "Augustin"] });
    for (let i = 0; i < 5; i++) await cmd(t, code, "room.addAI");
    await t.run(async ctx => {
      const room = (await ctx.db.query("rooms").first())!, ps = await ctx.db.query("players").collect();
      expect(room.ai?.talkSeconds).toBe(30);
      expect(ps.filter(p => p.ai).map(p => p.name).slice(0, 2)).toEqual(["Nellie", "Augustin"]);
    });
    expect(spokenSeconds(["x".repeat(140), "x".repeat(140)])).toBe(24);
  });
  test("the open core replaces the default pack and tells no strategy; its player knows only those who are seated", () => {
    const system = `${playerPrompt(undefined, { conversation: true }).text}\n\n# This table`;
    expect(openCore(system)).toMatch(/^You are one player[\s\S]*\n\n# This table$/);
    expect(openCore(system)).not.toMatch(/claim your true role/i);
    const p = { id: "a", rev: 0, core: "open", name: "Ann", playbook: { centaur: "c", werewolf: "w", pyre: "p" }, knows: { b: "talks", d: "never seated" } };
    const layer = memberLayer(p, [p, { id: "b", rev: 0, name: "Bea" }]);
    expect(layer).toContain("- Bea: talks"); expect(layer).not.toContain("never seated");
  });
});
