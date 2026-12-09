// @vitest-environment edge-runtime
/**
 * AI players (convex/ai.ts, shared/ai.ts): the turn contract, the scheduler's caps and round release, validation
 * through the dispatcher, and that a request holds nothing beyond the seat's own view. Through the real server
 * functions (convex-test), with decisions supplied by the test in place of a model.
 */
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import schema from "../convex/schema";
import { ROLE } from "../shared/roles";
import { AI_LIMITS, aiName, buildRequest, commandsFor, extractJson, parseDecision, tableDigest } from "../shared/ai";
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
    return { ...c, request: buildRequest({ kind: c.kind, view: { ...view!, powers: c.powers }, rulesText: GAME_RULES, notes: c.notes, chatSeen: c.chatSeen, opening: c.opening, turnsLeft: c.turnsLeft, messagesLeft: c.messagesLeft, ...(conversation ? { conversation: c.prior } : {}) }) };
  }));
}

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

  test("day: a round's words are held until every answer is in, then released; caps end the talk", async () => {
    const t = convexTest(schema, modules);
    const { code, room } = await aiTable(t);
    await cmd(t, code, "game.start");
    for (const c of await claimAll(t, room)) await t.mutation(internal.ai.answer, { turn: c.turn, answer: '{"notes":"","rules":[]}', chatSeen: 0 });
    let round = await claimAll(t, room);
    expect(round.map(c => c.kind)).toEqual(Array(5).fill("speak"));
    for (const c of round.slice(0, 4)) await t.mutation(internal.ai.answer, { turn: c.turn, answer: `{"notes":"said hi","say":"Hello from ${c.seat}","ready":false,"lean":${(c.seat + 1) % 5}}`, chatSeen: c.request.chatCount });
    expect(await messages(t)).toHaveLength(0); // nothing reaches the table while one answer is missing
    await t.mutation(internal.ai.answer, { turn: round[4].turn, answer: '{"notes":"","say":"","ready":false,"lean":0}', chatSeen: 0 });
    // Released: each answer is posted by its own scheduled post; run them.
    for (const x of (await turns(t, room)).filter(x => x.status === "answered")) await t.mutation(internal.ai.post, { turn: x._id });
    expect((await messages(t)).map(m => m.via)).toEqual(Array(4).fill("ai"));
    // The next round's request carries the talk and the seat's own notes.
    const st = await t.run(ctx => ctx.db.query("aiState").collect());
    await t.mutation(internal.ai.tick, { room, round: 1, at: st[0].tickAt! });
    round = await claimAll(t, room);
    expect(round).toHaveLength(5);
    expect(round[0].request.user).toContain("Hello from");
    expect(round.find(c => c.request.user.includes("said hi"))).toBeTruthy();
    // Everyone passes and is ready: the vote opens with one VOTE turn each.
    for (const c of round) await t.mutation(internal.ai.answer, { turn: c.turn, answer: '{"notes":"","say":"","ready":true,"lean":1}', chatSeen: c.request.chatCount });
    for (const x of (await turns(t, room)).filter(x => x.status === "answered")) await t.mutation(internal.ai.post, { turn: x._id });
    expect((await roomOf(t, room))!.phase).toBe("vote");
    const votes = await claimAll(t, room);
    expect(votes.map(c => c.kind)).toEqual(Array(5).fill("vote"));
    // Two vote now; the rest never answer: at the count they vote their last lean, not at random.
    for (const c of votes.slice(0, 2)) await t.mutation(internal.ai.answer, { turn: c.turn, answer: `{"notes":"","vote":${c.seat === 0 ? 2 : 0}}`, chatSeen: 0 });
    const r = await roomOf(t, room);
    await t.mutation(internal.ai.release, { room, round: r!.round, batch: votes.length ? (await turns(t, room)).find(x => x.kind === "vote")!.batch : 0 });
    await t.mutation(internal.timers.voteEnds, { room, round: r!.round });
    const end = (await roomOf(t, room))!.game as { forcedVotes: number[]; votes: number[] };
    expect((await roomOf(t, room))!.phase).toBe("ended");
    expect(end.forcedVotes).toEqual([]);
  });

  test("per-seat caps: a seat out of messages gets no more turns and is made ready", async () => {
    const t = convexTest(schema, modules);
    const { code, room } = await aiTable(t);
    await cmd(t, code, "game.start");
    for (const c of await claimAll(t, room)) await t.mutation(internal.ai.answer, { turn: c.turn, answer: '{"notes":"","rules":[]}', chatSeen: 0 });
    for (let k = 0; k < AI_LIMITS.dayBatches + 2; k++) {
      const round = await claimAll(t, room);
      if (!round.length) break;
      for (const c of round) await t.mutation(internal.ai.answer, { turn: c.turn, answer: `{"notes":"","say":"msg ${k} from ${c.seat}","ready":false,"lean":null}`, chatSeen: c.request.chatCount });
      for (const x of (await turns(t, room)).filter(x => x.status === "answered")) await t.mutation(internal.ai.post, { turn: x._id });
      const st = (await t.run(ctx => ctx.db.query("aiState").collect()))[0];
      if (st.tickAt) await t.mutation(internal.ai.tick, { room, round: 1, at: st.tickAt });
    }
    const speaks = (await turns(t, room)).filter(x => x.kind === "speak");
    for (let s = 0; s < 5; s++) expect(speaks.filter(x => x.seat === s).length).toBeLessThanOrEqual(AI_LIMITS.seatTurns);
    for (let s = 0; s < 5; s++) expect((await messages(t)).filter(m => m.text.endsWith(`from ${s}`)).length).toBeLessThanOrEqual(AI_LIMITS.seatMessages);
    expect((await roomOf(t, room))!.phase).toBe("vote"); // every AI seat ran out of turns and was made ready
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
    const day1 = await claimAll(t, room, true);
    expect(day1.length).toBe(5);
    const d0 = day1.find(c => c.seat === 0)!;
    expect(d0.request.messages).toHaveLength(3); // plan sent, plan reply, this turn
    expect(d0.request.messages![1]).toEqual({ role: "assistant", content: [{ type: "text", text: '{"rules":[]}' }] });
    // The seat block is sent again only when it changed (night results arrive after the plan; the deal is random).
    expect(d0.request.user.includes("# You (updated)")).toBe(d0.request.seatBlock !== plans.find(c => c.seat === 0)!.request.seatBlock);
    for (const c of day1) await t.mutation(internal.ai.answer, { turn: c.turn, answer: `{"say":"hello from ${c.seat}","ready":false,"lean":null}`, chatSeen: c.request.chatCount, sent: c.request.user, reply: `{"say":"hello from ${c.seat}"}`, seatBlock: c.request.seatBlock });
    for (const x of (await turns(t, room)).filter(x => x.status === "answered")) await t.mutation(internal.ai.post, { turn: x._id });
    const st = (await t.run(ctx => ctx.db.query("aiState").collect()))[0];
    if (st.tickAt) await t.mutation(internal.ai.tick, { room, round: 1, at: st.tickAt });
    const day2 = await claimAll(t, room, true);
    const e0 = day2.find(c => c.seat === 0)!;
    expect(e0.request.messages).toHaveLength(5);
    expect(e0.request.user).not.toContain("# You"); // unchanged seat block is not sent again
    expect(e0.request.user).toContain("hello from 1");
    expect(e0.request.user).not.toContain("hello from 0"); // its own message is in its own reply already
    expect(e0.request.system).toBe(d0.request.system); // one cached prefix for the whole game
    expect(e0.request.messages!.slice(0, 3)).toEqual(d0.request.messages!.slice(0, 2).concat([{ role: "user", content: d0.request.user }])); // append-only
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
    const claimed = await claimAll(t, room);
    expect(claimed.map(c => c.seat).sort()).toEqual([0, 1, 3, 4]);
    expect((await turns(t, room)).find(x => x.seat === 2 && x.kind === "speak")!.status).toBe("dropped");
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
