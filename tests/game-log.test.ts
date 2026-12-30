// @vitest-environment edge-runtime
/**
 * Nothing about a game is lost (convex/recorded.ts, shared/gameLog.ts): the `gameLog` table alone rebuilds every moment
 * of a game: the stored state after each thing that happened, and with it exactly what each player's screen showed.
 */
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { apply, changeOf, clean, diff, replay, type Entry, type Json, type State } from "../shared/gameLog";

const modules = import.meta.glob("../convex/**/*.ts");
const sources = import.meta.glob("../convex/*.ts", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const PEOPLE = ["Ada", "Bo", "Cy", "Di", "Ed"].map(name => ({ subject: `user-${name}`, name }));
const [ada, bo, cy, di, ed] = PEOPLE;
type T = ReturnType<typeof convexTest>;

beforeEach(() => { process.env.CONVEX_SITE_URL = "https://example-deployment.convex.site"; });

const logOf = (t: T, game?: number) => t.run(async ctx => (await ctx.db.query("gameLog").collect()).filter(e => game === undefined || e.game === game)) as unknown as Promise<Entry[]>;
/** The tables as they are stored now, in the log's own terms. */
const stored = (t: T): Promise<State> => t.run(async ctx => {
  const of = async (n: keyof State) => Object.fromEntries((await ctx.db.query(n).collect()).map(d => [d._id, clean(n, d)]));
  return { rooms: await of("rooms"), players: await of("players"), messages: await of("messages"), suspicions: await of("suspicions"), aiTurns: await of("aiTurns") };
});
const last = (es: Entry[]) => [...replay(es)].at(-1)!;

async function table(cards: string[]) {
  const t = convexTest(schema, modules);
  const { code } = (await t.withIdentity(ada).mutation(api.commands.run, { id: "room.create", args: { playtest: true } })) as { code: string };
  const run = (who: typeof ada, id: string, args: Record<string, unknown> = {}) => t.withIdentity(who).mutation(api.commands.run, { id, code, args });
  for (const who of PEOPLE.slice(1)) await run(who, "room.join", { code });
  const room = async () => (await t.run(ctx => ctx.db.query("rooms").first()))!;
  await run(ada, "setup.setCenter", { count: cards.length - PEOPLE.length });
  for (const role of (await room()).settings.deck) await run(ada, "setup.removeRole", { role });
  for (const role of cards) await run(ada, "setup.addRole", { role });
  const players = await t.run(ctx => ctx.db.query("players").collect());
  await run(ada, "setup.fixDeal", { cards, seats: players.map(p => p._id), seed: 7 });
  const timer = async (name: "nightEnds" | "dayEnds" | "voteEnds") => t.mutation(internal.timers[name], { room: (await room())._id, round: (await room()).round });
  return { t, code, run, room, timer };
}
const CARDS = ["sage", "rustler", "echo", "hush", "werewolf", "centaur", "werewolf", "phoenix"];
const at = (i: number) => ({ k: "p", i }), pick = (...targets: Json[]) => ({ branches: [], otherwise: { kind: "pick", targets } });

/** Every id in a text swapped for another, all at once. */
const renamed = (s: string, ids: Map<string, string>) => (ids.size ? s.replace(new RegExp([...ids.keys()].join("|"), "g"), x => ids.get(x)!) : s);
/** A view without what differs between two databases or two readings: ids, and the clock of the reading itself. */
const comparable = (view: Json, ids: Map<string, string>) => {
  const s = JSON.stringify(view, (k, v) => (["serverNow", "presence", "mcpUrl", "lastSeenAt", "at"].includes(k) || (k === "id" && typeof v === "string" && v.includes("messages")) ? undefined : v));
  return JSON.parse(renamed(s, ids));
};

describe("a game rebuilt from its log", () => {
  test("is what was stored, and what each player saw, after every single step", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(1_800_000_000_000);
    try {
      const { t, code, run, timer } = await table(CARDS);
      const seen: { entries: number; db: State; views: Json[] }[] = [];
      const look = async () => {
        const views = await Promise.all(PEOPLE.map(p => t.withIdentity(p).query(api.rooms.view, { code }).catch(e => String(e.data ?? e))));
        seen.push({ entries: (await logOf(t, 1)).length, db: await stored(t), views });
      };
      const step = async (f: () => Promise<unknown>) => { vi.setSystemTime(Date.now() + 1000); await f(); await look(); };
      const does = (who: typeof ada, id: string, args: Record<string, unknown> = {}) => step(() => run(who, id, args));

      await does(bo, "chat.send", { text: "Before the deal." });
      await does(ada, "game.start");
      await does(ada, "night.planStep", { step: "read", plan: pick(at(3)) });
      await does(ada, "night.planStep", { step: "read", plan: pick(at(1)) });
      await does(cy, "night.planStep", { step: "echo", plan: pick(at(1)) });
      await does(bo, "night.planStep", { step: "peek", plan: pick(at(4)) });
      await does(bo, "night.clearStep", { step: "peek" });
      await step(() => timer("nightEnds"));
      await does(ada, "notes.token", { seat: 1, token: "werewolf" });
      await does(ada, "notes.token", { seat: 1, token: "werewolf", on: false });
      await does(ada, "notes.token", { center: 0, token: "phoenix" });
      await does(bo, "chat.send", { text: "I'm the Rustler." });
      await does(di, "day.cutLine", { seat: 0 });
      await does(ed, "day.ready", { ready: true });
      await does(ed, "day.ready", { ready: false });
      vi.setSystemTime(Date.now() + 120_000);
      await step(() => timer("dayEnds"));
      await does(ada, "day.vote", { seat: 1 });
      await does(ada, "day.vote", { seat: 4 });
      await does(bo, "day.vote", { seat: 4 });
      await does(bo, "day.clearVote");
      await step(() => timer("voteEnds"));
      await does(cy, "chat.send", { text: "Well played." });

      const entries = await logOf(t, 1), frames = [...replay(entries)];
      expect(seen.at(-1)!.db.rooms[entries[0].room].phase).toBe("ended");
      for (const s of seen) expect(frames[s.entries - 1].state).toEqual(s.db);
      // Every change of mind is there, with who did it and when.
      const acts = entries.flatMap(e => e.acts.map(a => [a.id, a.seat ?? null, a.args, a.via]));
      expect(acts.filter(a => a[1] === 0 && a[0] === "day.vote").map(a => a[2])).toEqual([{ seat: 1 }, { seat: 4 }]);
      expect(acts.filter(a => a[3] === "timer").map(a => a[0])).toEqual(["timer.night", "timer.day", "timer.vote"]);

      // The screens: each rebuilt state, put into an empty database, shows every player the same view.
      for (const s of seen) {
        const { state } = frames[s.entries - 1], fresh = convexTest(schema, modules), then = seen.indexOf(s);
        const mine = new Map<string, string>(), theirs = new Map<string, string>();
        await fresh.run(async ctx => {
          const db = ctx.db as Json, [roomId, room] = Object.entries(state.rooms)[0];
          const swap = (x: Json) => JSON.parse(renamed(JSON.stringify(x), mine));
          const id = await db.insert("rooms", { ...room, host: undefined, game: undefined }); mine.set(roomId, id);
          for (const [old, p] of Object.entries(state.players)) mine.set(old, await db.insert("players", swap(p)));
          await db.patch(id, swap({ host: room.host, game: room.game, settings: room.settings }));
          for (const table of ["messages", "suspicions"] as const) for (const doc of Object.values(state[table])) await db.insert(table, swap(doc));
        });
        for (const [old, now] of mine) theirs.set(now, old);
        vi.setSystemTime(frames[s.entries - 1].entry.at);
        for (const [i, p] of PEOPLE.entries()) {
          const view = await fresh.withIdentity(p).query(api.rooms.view, { code }).catch(e => String(e.data ?? e));
          expect(comparable(view, theirs), `${p.name}, step ${then}`).toEqual(comparable(s.views[i], new Map()));
        }
      }
      expect(seen.some(s => String(s.views[0]).includes("UNREACHABLE"))).toBe(true);
    } finally { vi.useRealTimers(); }
  });

  test("survives being abandoned, dealt again, and the whole table leaving", async () => {
    const { t, run, room, timer } = await table(CARDS);
    await run(ada, "game.start");
    await run(ada, "night.planStep", { step: "read", plan: pick(at(2)) });
    const abandoned = await stored(t), id = (await room())._id;
    await run(ada, "game.abandon");
    await run(ada, "setup.setTimer", { timer: "day", seconds: 240 });
    await run(ada, "game.start");
    await timer("nightEnds");
    await run(ada, "game.abandon");
    await run(cy, "room.leave");
    const before = await logOf(t);
    for (const who of [bo, di, ed, ada]) await run(who, "room.leave");
    expect(await stored(t)).toMatchObject({ rooms: {}, players: {} });

    const first = [...replay(await logOf(t, 1))];
    expect(first.at(-2)!.state).toEqual(abandoned);
    expect(first.at(-1)!.room.game).toBeUndefined();
    const second = await logOf(t, 2), third = await logOf(t, 3), end = last(third);
    expect(second[0].start!.room.settings.daySeconds).not.toBe(240);
    expect(second.flatMap(e => e.acts.map(a => a.id))).toEqual(["setup.setTimer", "game.start", "timer.night", "game.abandon"]);
    expect(third.flatMap(e => e.acts.map(a => a.id))).toEqual(Array(5).fill("room.leave"));
    expect(end.room).toBeUndefined();
    expect([...replay(second)].find(f => f.room?.phase === "day")!.room.game.log.length).toBeGreaterThan(0);
    // Rows written earlier were left alone.
    const after = await logOf(t);
    expect(after.slice(0, before.length)).toEqual(before);
    expect(after.every(e => (e.room as string) === id)).toBe(true);
  });

  test("a log with a piece missing or changed is refused, not replayed wrongly", async () => {
    const { t, run } = await table(CARDS);
    await run(ada, "game.start");
    await run(ada, "night.planStep", { step: "read", plan: pick(at(2)) });
    const log = await logOf(t, 1), at1 = log.findIndex(e => e.acts[0]?.id === "game.start");
    expect(() => last(log)).not.toThrow();
    expect(() => last(log.slice(1))).toThrow(/beginning/);
    // A later snapshot is trusted over what came before it.
    const before = [...replay(log)][at1 - 1], start = { room: before.room, players: Object.entries(before.state.players).map(([id, doc]) => ({ id, doc })) };
    expect(last([...log.slice(0, at1 - 2), { ...log[at1], start }, ...log.slice(at1 + 1)]).room).toEqual(last(log).room);
    expect(() => last(log.filter((_, i) => i !== at1 - 1))).toThrow(/does not give the state/);
  });

  test("AI players' turns are in it, with their notes; their prompts and any secret are not", async () => {
    const { t, code, run, room } = await table(CARDS.slice(0, 8));
    for (const who of [di, ed]) await run(who, "room.leave");
    await run(ada, "setup.clearDeal");
    await run(ada, "ai.connectRunner");
    for (let i = 0; i < 2; i++) await run(ada, "room.addAI");
    await run(ada, "game.start");
    const claimed = await t.mutation(internal.ai.claim, { rooms: [(await room())._id], by: "test" });
    for (const c of claimed) await t.mutation(internal.ai.answer, { turn: c.turn, answer: '{"notes":"keep calm","rules":[]}', chatSeen: 0, sent: "THE PROMPT", reply: "x", seatBlock: "y" });
    const log = await logOf(t, 1), end = last(log), text = JSON.stringify(log);
    expect(Object.values(end.state.aiTurns).filter((x: Json) => x.notes === "keep calm")).toHaveLength(2);
    expect(text).not.toContain("THE PROMPT");
    expect(text).not.toContain("runnerKeyHash");
    expect(log.flatMap(e => e.acts).some(a => a.id === "night.ready" && a.via === "ai")).toBe(true);
    // Nothing of the log reaches a player.
    expect(JSON.stringify(await t.withIdentity(ada).query(api.rooms.view, { code }))).not.toMatch(/gameLog|logged/);
  });

  test("a runner gets the log of a finished game of AI players only", async () => {
    const { t, run, room, timer } = await table(CARDS);
    for (const who of [bo, cy, di, ed]) await run(who, "room.leave");
    await run(ada, "setup.clearDeal");
    await run(ada, "ai.connectRunner");
    for (let i = 0; i < 4; i++) await run(ada, "room.addAI");
    const play = async () => {
      await run(ada, "game.start");
      const rooms = [(await room())._id], ask = () => t.query(internal.ai.finishedLog, { rooms });
      await timer("nightEnds"); await timer("dayEnds");
      expect(await ask()).toBeNull();
      await timer("voteEnds");
      return ask();
    };
    expect(await play()).toBeNull(); // Ada has a seat: her notes are hers
    await run(ada, "game.playAgain");
    await run(ada, "room.sitOut", { out: true });
    await run(ada, "room.addAI");
    expect(last((await play()) as unknown as Entry[]).room.game.outcome).toBeTruthy();
  });

  test("heartbeats fill no rows in the lobby or while a player stays online; a return during a game is kept", async () => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(1_800_000_000_000);
    try {
      const { t, run } = await table(CARDS);
      const beat = async (ms: number) => { vi.setSystemTime(Date.now() + ms); await run(bo, "presence.heartbeat"); return (await logOf(t)).length; };
      const lobby = (await logOf(t)).length;
      expect(await beat(0)).toBe(lobby);
      expect(await beat(60_000)).toBe(lobby);
      await run(ada, "game.start");
      const seen = Object.values(last(await logOf(t, 1)).state.players).find((p: Json) => p.name === "Bo");
      expect(seen.lastSeenAt).toBe(Date.now());
      const n = (await logOf(t)).length;
      expect(await beat(5000)).toBe(n);
      expect(await beat(5000)).toBe(n);
      expect(await beat(60_000)).toBe(n + 1);
    } finally { vi.useRealTimers(); }
  });
});

test("every mutation is a recorded one", () => {
  for (const [file, text] of Object.entries(sources)) {
    if (file.endsWith("/recorded.ts")) continue;
    for (const [, names] of text.matchAll(/import \{([^}]*)\} from "\.\/_generated\/server"/g)) expect(names.split(",").map(s => s.trim()), file).not.toEqual(expect.arrayContaining([expect.stringMatching(/^(internalM|m)utation$/)]));
    expect(text, file).not.toMatch(/mutationGeneric|internalMutationGeneric/);
  }
});

test("a difference applied gives the new document, whatever changed", () => {
  const a = { x: 1, list: [1, { y: 2 }, 3], gone: true, deep: { "2": ["a"] } }, b = { x: null, list: [1, { y: 3, z: [] }, 3, 4], deep: { "2": [], "5": ["b"] } };
  expect(apply(a, diff(a, b))).toEqual(b);
  expect(apply(b, diff(b, a))).toEqual(a);
  expect(diff(a, structuredClone(a))).toEqual([]);
  expect(apply(undefined, changeOf("rooms", undefined, b))).toEqual(b);
  expect(apply(a, changeOf("rooms", a, undefined))).toBeUndefined();
});

describe("the Day Mare's question", () => {
  test("is asked once, in the discussion, and only its player learns the answer", async () => {
    const { t, code, run, timer } = await table(["daymare", "werewolf", "sage", "rustler", "centaur", "sentry", "werewolf", "phoenix"]);
    const journal = async (who: typeof ada) => JSON.stringify(((await t.withIdentity(who).query(api.rooms.view, { code })) as Json).game.mine.journal);
    await run(ada, "game.start");
    await expect(run(ada, "day.compare", { a: 1, b: 2 })).rejects.toThrow();
    await timer("nightEnds");
    await expect(run(bo, "day.compare", { a: 0, b: 2 })).rejects.toThrow();
    await expect(run(ada, "day.compare", { a: 0, b: 1 })).rejects.toThrow();
    const before = await journal(bo);
    expect(await run(ada, "day.compare", { a: 1, b: 2 })).toMatchObject({ sameTeam: false });
    expect(await journal(ada)).toContain("compare");
    expect(await journal(bo)).toBe(before);
    await expect(run(ada, "day.compare", { a: 2, b: 3 })).rejects.toThrow();
  });
});
