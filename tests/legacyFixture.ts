/** Test only: writes a Better Auth `account` row as that system stored it. The shipped stand-in component only reads. */
import { mutationGeneric } from "convex/server";
import { v } from "convex/values";

export const insertAccount = mutationGeneric({
  args: { providerId: v.string(), accountId: v.string(), userId: v.string() },
  handler: async (ctx, row) => { await ctx.db.insert("account", { ...row, createdAt: 1, updatedAt: 1 }); },
});
