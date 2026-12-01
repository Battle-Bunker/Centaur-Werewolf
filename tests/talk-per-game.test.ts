// @vitest-environment edge-runtime
/**
 * Table talk belongs to one game (convex/scope.ts `talkGame`): two games in one room, through the real server
 * functions. The app view (convex/rooms.ts) and the assistant view (convex/agent.ts) show the current game's talk only.
 */
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { versionKey } from "../shared/commands";

const modules = import.meta.glob("../convex/**/*.ts");
const ada = { subject: "user-ada", name: "Ada" }, bo = { subject: "user-bo", name: "Bo" }, cy = { subject: "user-cy", name: "Cy" };

test("a new game starts with none of the previous game's talk, in the app and for an assistant", async () => {
  process.env.CONVEX_SITE_URL = "https://example-deployment.convex.site";
  const t = convexTest(schema, modules);
  const as = (who: typeof ada) => t.withIdentity(who);
  const run = (who: typeof ada, id: string, args: Record<string, unknown> = {}) => as(who).mutation(api.commands.run, { id, code, args });
  const { code } = (await as(ada).mutation(api.commands.run, { id: "room.create", args: {} })) as { code: string };
  for (const who of [bo, cy]) await as(who).mutation(api.commands.run, { id: "room.join", args: { code } });
  const room = async () => (await t.run(ctx => ctx.db.query("rooms").first()))!;
  const me = (await t.run(ctx => ctx.db.query("players").collect())).find(p => p.name === "Bo")!._id;
  const app = async () => (await as(bo).query(api.rooms.view, { code }))!.messages.map(m => m.text);
  const agent = async () => { const v = (await t.query(internal.agent.view, { player: me, code, now: Date.now() })) as { chat: { n: number; text: string }[]; chatCount: number }; expect(v.chatCount).toBe(v.chat.length); return v.chat.map(m => m.text); };
  const version = async () => (await t.query(internal.agent.tick, { player: me, code }))!.version;
  /** One game, from the lobby to its result: the night and the vote end as their timers would end them. */
  const play = async (n: number) => {
    await run(ada, "chat.send", { text: `lobby ${n}` });
    await run(ada, "game.start");
    await t.mutation(internal.timers.nightEnds, { room: (await room())._id, round: (await room()).round });
    expect((await room()).phase).toBe("day");
    await run(bo, "chat.send", { text: `day ${n}` });
    await run(ada, "day.endDiscussion");
    await t.mutation(internal.timers.voteEnds, { room: (await room())._id, round: (await room()).round });
    expect((await room()).phase).toBe("ended");
    await run(cy, "chat.send", { text: `after ${n}` });
  };

  // A message from before talk was kept per game (no `game`): it belongs to no current game.
  await t.run(async ctx => { const r = (await ctx.db.query("rooms").first())!; await ctx.db.insert("messages", { room: r._id, round: 0, phase: "lobby", player: me, name: "Bo", text: "legacy", via: "app" }); });
  await play(1);
  // The result screen still shows the talk of the game just finished, with the lobby chatter that led into it.
  const first = ["lobby 1", "day 1", "after 1"];
  expect(await app()).toEqual(first);
  expect(await agent()).toEqual(first);
  const ended = await version();

  // Back in the lobby: the talk starts afresh, and the lobby's chatter belongs to the game that follows.
  await run(ada, "game.playAgain");
  expect(await app()).toEqual([]);
  expect(await agent()).toEqual([]);
  await play(2);
  const second = ["lobby 2", "day 2", "after 2"];
  expect(await app()).toEqual(second);
  expect(await agent()).toEqual(second);
  // The same number of messages in another game is still a change for room_wait { until: "chat" }.
  expect(versionKey(await version(), "chat")).not.toBe(versionKey(ended, "chat"));

  // Nothing is deleted: every message is still stored, stamped with its game.
  const stored = await t.run(ctx => ctx.db.query("messages").collect());
  expect(stored.map(m => [m.text, m.game])).toEqual([["legacy", undefined], ...first.map(x => [x, 1]), ...second.map(x => [x, 2])]);
});
