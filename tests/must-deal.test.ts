// @vitest-environment edge-runtime
/** Required cards end to end: set by the host, told to every seat, and kept by the deal the server makes. */
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";

const modules = import.meta.glob("../convex/**/*.ts");
const ada = { subject: "user-ada", name: "Ada" };

test("a required card is never left in the centre", async () => {
  process.env.CONVEX_SITE_URL = "https://example-deployment.convex.site";
  const t = convexTest(schema, modules);
  const run = (id: string, args: Record<string, unknown> = {}) => t.withIdentity(ada).mutation(api.commands.run, { id, code, args });
  const { code } = (await t.withIdentity(ada).mutation(api.commands.run, { id: "room.create", args: { playtest: true } })) as { code: string };
  const room = async () => (await t.run(ctx => ctx.db.query("rooms").first()))!;
  const me = (await t.run(ctx => ctx.db.query("players").collect()))[0]._id;
  // biome-ignore lint: a loose view for the test.
  const view = async () => (await t.query(internal.agent.view, { player: me, code, now: Date.now() })) as any;
  for (let i = 0; i < 4; i++) await run("room.addBot");
  await run("setup.useRecommended");
  expect((await view()).table.requiredCards).toEqual([]);
  await run("setup.setMustDeal", { team: "pyre", roles: ["phoenix"] });
  await expect(run("setup.setMustDeal", { team: "pyre", roles: ["werewolf"] })).rejects.toThrow(/not on this team/);
  expect((await view()).table.requiredCards).toEqual([expect.stringMatching(/^Pyre: at least one Phoenix card/)]);
  // One Phoenix among eight cards: left to chance it would be in the centre in 3 games of 8.
  for (let g = 0; g < 25; g++) {
    await run("game.start");
    expect((await room()).game.state.dealt).toContain("phoenix");
    await run("game.abandon");
  }
  await run("setup.setMustDeal", { team: "pyre", roles: [] });
  expect((await room()).settings).not.toHaveProperty("mustDeal");
});
