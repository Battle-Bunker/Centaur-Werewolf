// @vitest-environment edge-runtime
/**
 * What an assistant needs from the MCP surface to set up and play without guessing: the lobby says what stops the
 * deal, setup changes answer with it, the deck's caveats name only cards in it, and the day and vote list only the
 * humans the table waits for (bots are never waited for).
 */
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { caveats } from "../convex/agent";

const modules = import.meta.glob("../convex/**/*.ts");
const ada = { subject: "user-ada", name: "Ada" };

test("the distortion caveat names the distorting cards in the deck", () => {
  const lines = caveats(["werewolf", "lure", "phoenix", "sage", "centaur"]);
  const line = lines.find(l => l.startsWith("Distortion"))!;
  expect(line).toContain("(Lure)");
  expect(line).not.toContain("Glamour");
});

test("lobby start problems, setup answers and who the table waits for", async () => {
  process.env.CONVEX_SITE_URL = "https://example-deployment.convex.site";
  const t = convexTest(schema, modules);
  const run = (id: string, args: Record<string, unknown> = {}) => t.withIdentity(ada).mutation(api.commands.run, { id, code, args });
  const { code } = (await t.withIdentity(ada).mutation(api.commands.run, { id: "room.create", args: {} })) as { code: string };
  const room = async () => (await t.run(ctx => ctx.db.query("rooms").first()))!;
  const me = (await t.run(ctx => ctx.db.query("players").collect())).find(p => p.name === "Ada")!._id;
  // biome-ignore lint: a loose view for the test.
  const view = async () => (await t.query(internal.agent.view, { player: me, code, now: Date.now() })) as any;

  for (let i = 0; i < 4; i++) await run("room.addBot");
  await run("setup.useRecommended");
  expect((await view()).table.startProblem).toBeNull();

  const removed = (await run("setup.removeRole", { role: "sage" })) as { deckProblem: string | null };
  expect(removed.deckProblem).toMatch(/The deck needs \d+ cards/);
  expect((await view()).table.startProblem).toMatch(/The deck needs \d+ cards/);
  const added = (await run("setup.addRole", { role: "sage" })) as { deckProblem: string | null };
  expect(added.deckProblem).toBeNull();

  await run("game.start");
  await t.mutation(internal.timers.nightEnds, { room: (await room())._id, round: (await room()).round });
  const day = (await view()).day;
  expect(day.notReady).toHaveLength(1);
  expect(day.notReady[0]).toMatch(/^Ada/);
  await run("day.endDiscussion");
  const vote = (await view()).vote;
  expect(vote.notYetVoted).toHaveLength(1);
});

test("the host can remove a bot by the id the view shows, or by name", async () => {
  process.env.CONVEX_SITE_URL = "https://example-deployment.convex.site";
  const t = convexTest(schema, modules);
  const run = (id: string, args: Record<string, unknown> = {}) => t.withIdentity(ada).mutation(api.commands.run, { id, code, args });
  const { code } = (await t.withIdentity(ada).mutation(api.commands.run, { id: "room.create", args: {} })) as { code: string };
  const me = (await t.run(ctx => ctx.db.query("players").collect())).find(p => p.name === "Ada")!._id;
  // biome-ignore lint: a loose view for the test.
  const players = async () => ((await t.query(internal.agent.view, { player: me, code, now: Date.now() })) as any).players as { id: string; name: string }[];
  await run("room.addBot");
  await run("room.addBot");
  const [, first, second] = await players();
  await run("room.remove", { player: first.id });
  await run("room.remove", { player: second.name.toUpperCase() });
  expect((await players()).map(p => p.name)).toEqual(["Ada"]);
});
