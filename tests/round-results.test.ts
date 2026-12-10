// @vitest-environment edge-runtime
/**
 * The durable record of each resolved round (schema `roundResults`, convex/game.ts `recordRound`): written at the count,
 * one row per game, and kept when the room deals again.
 */
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");
const ada = { subject: "user-ada", name: "Ada" }, bo = { subject: "user-bo", name: "Bo" }, cy = { subject: "user-cy", name: "Cy" };

test("every resolved round leaves a record that Play again does not remove", async () => {
  process.env.CONVEX_SITE_URL = "https://example-deployment.convex.site";
  const t = convexTest(schema, modules);
  const as = (who: typeof ada) => t.withIdentity(who);
  const run = (who: typeof ada, id: string, args: Record<string, unknown> = {}) => as(who).mutation(api.commands.run, { id, code, args });
  const { code } = (await as(ada).mutation(api.commands.run, { id: "room.create", args: {} })) as { code: string };
  for (const who of [bo, cy]) await as(who).mutation(api.commands.run, { id: "room.join", args: { code } });
  const room = async () => (await t.run(ctx => ctx.db.query("rooms").first()))!;
  const play = async () => {
    await run(ada, "game.start");
    await t.mutation(internal.timers.nightEnds, { room: (await room())._id, round: (await room()).round });
    await run(ada, "day.endDiscussion");
    await t.mutation(internal.timers.voteEnds, { room: (await room())._id, round: (await room()).round });
    expect((await room()).phase).toBe("ended");
  };
  await play();
  const records = () => t.run(ctx => ctx.db.query("roundResults").collect());
  const [first] = await records();
  const r = await room(), o = r.game.outcome;
  expect(first).toMatchObject({ room: r._id, code, round: r.round, eliminated: o.deaths, winningTeam: o.winningTeam, headline: o.headline, wolvesDown: o.wolvesDown, centaursDown: o.centaursDown });
  expect(first.seats.map(s => s.name).sort()).toEqual(["Ada", "Bo", "Cy"]);
  expect(first.seats.map(s => s.dealt)).toEqual(r.game.state.dealt);
  expect(first.seats.map(s => s.vote)).toEqual(r.game.votes);
  first.seats.forEach((s, i) => expect(!!s.counted).toBe(o.deaths.includes(i)));
  expect(first.rules).toEqual(r.game.state.rules);

  await run(ada, "game.playAgain");
  await play();
  const both = await records();
  expect(both.map(x => x.round)).toEqual([first.round, first.round + 1]);
  expect(both[0]).toEqual(first);
});
