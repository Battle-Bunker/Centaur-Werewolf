// @vitest-environment edge-runtime
/**
 * CR-20: a command the page stamped with `sentAt` is judged at the moment it was sent, not only when it arrives, so a
 * link that held a message cannot deliver, after a Hush's cut has ended, what was typed during it; and one older than
 * LATE_SEND_MS (the page has said "Not sent") is refused whenever it arrives. sim/research/late-send-check.mts checks
 * the same through a real websocket and a stalled link.
 */
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api, internal } from "../convex/_generated/api";
import schema from "../convex/schema";
import { LATE_SEND_MS, UNREACHABLE } from "../convex/presence";

const modules = import.meta.glob("../convex/**/*.ts");
const ada = { subject: "user-ada", name: "Ada" }, bo = { subject: "user-bo", name: "Bo" }, cy = { subject: "user-cy", name: "Cy" };

test("a stamped message is refused if it was sent during a cut or too long ago, and accepted otherwise", async () => {
  process.env.CONVEX_SITE_URL = "https://example-deployment.convex.site";
  const t = convexTest(schema, modules);
  const as = (who: typeof ada) => t.withIdentity(who);
  const { code } = (await as(ada).mutation(api.commands.run, { id: "room.create", args: {} })) as { code: string };
  for (const who of [bo, cy]) await as(who).mutation(api.commands.run, { id: "room.join", args: { code } });
  const room = async () => (await t.run(ctx => ctx.db.query("rooms").first()))!;
  await as(ada).mutation(api.commands.run, { id: "game.start", code, args: {} });
  await t.mutation(internal.timers.nightEnds, { room: (await room())._id, round: (await room()).round });
  expect((await room()).phase).toBe("day");

  const send = (text: string, sentAt?: number) => as(bo).mutation(api.commands.run, { id: "chat.send", code, args: { text }, ...(sentAt !== undefined ? { sentAt } : {}) });
  const texts = async () => (await as(ada).query(api.rooms.view, { code }))!.messages.map(m => m.text);

  // The heartbeat answers with the server's clock, which the page stamps by.
  const beat = (await as(bo).mutation(api.commands.run, { id: "presence.heartbeat", code, args: {} })) as { now: number };
  expect(Math.abs(beat.now - Date.now())).toBeLessThan(5000);

  await send("unstamped");
  await send("fresh", Date.now());
  await send("a little late", Date.now() - (LATE_SEND_MS - 2000));
  await expect(send("held too long", Date.now() - LATE_SEND_MS - 1000)).rejects.toThrow(UNREACHABLE);

  // Bo's seat was cut from 30 s ago until 2 s ago: the cut is over now.
  const seat = ((await room()).game as { seats: string[] }).seats.indexOf((await t.run(ctx => ctx.db.query("players").collect())).find(p => p.name === "Bo")!._id);
  await t.run(async ctx => {
    const r = (await ctx.db.query("rooms").first())!;
    const game = r.game as { seatEffects?: unknown[] };
    (game.seatEffects ??= []).push({ seat, kind: "blackout", from: Date.now() - 30_000, until: Date.now() - 2_000, by: 0, source: "hush" });
    await ctx.db.patch(r._id, { game });
  });
  await expect(send("typed during the cut", Date.now() - 4000)).rejects.toThrow(UNREACHABLE);
  await send("typed after the cut", Date.now() - 1000);
  await send("unstamped after the cut");

  expect(await texts()).toEqual(["unstamped", "fresh", "a little late", "typed after the cut", "unstamped after the cut"]);
});
