/** The scheduled ends of the night's planning, the discussion and the vote. Each checks it is still the timer for the current moment (round and phase). */
import { v } from "convex/values";
import { because, internalMutation } from "./recorded";
import { endNight, endVote, revealOpening, startVote, type Game } from "./game";

export const nightEnds = internalMutation({
  args: { room: v.id("rooms"), round: v.number() },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room || room.phase !== "night" || room.round !== a.round) return;
    await because(ctx, { id: "timer.night", via: "timer" }, () => endNight(ctx, room));
  },
});

export const dayEnds = internalMutation({
  args: { room: v.id("rooms"), round: v.number() },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room || room.phase !== "day" || room.round !== a.round) return;
    await because(ctx, { id: "timer.day", via: "timer" }, () => startVote(ctx, room));
  },
});

export const openingEnds = internalMutation({
  args: { room: v.id("rooms"), round: v.number() },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room || room.phase !== "day" || room.round !== a.round) return;
    await because(ctx, { id: "timer.opening", via: "timer" }, () => revealOpening(ctx, room, room.game as Game));
  },
});

export const voteEnds = internalMutation({
  args: { room: v.id("rooms"), round: v.number() },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room || room.phase !== "vote" || room.round !== a.round) return;
    await because(ctx, { id: "timer.vote", via: "timer" }, () => endVote(ctx, room));
  },
});
