/**
 * The one question still asked of the Better Auth data: which old user id did this Google account have? Better Auth
 * kept a row per sign-in method in `account`: `providerId` "google", `accountId` the Google account's subject id (the
 * same `sub` Convex Auth gets from Google), `userId` the old user. The table is read as it lies, without a schema
 * (declaring one would have to match every row Better Auth ever wrote); there are a handful of rows.
 */
import { queryGeneric } from "convex/server";
import { v } from "convex/values";

export const userIdForGoogle = queryGeneric({
  args: { sub: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { sub }) => {
    for await (const a of ctx.db.query("account")) if (a.providerId === "google" && a.accountId === sub && typeof a.userId === "string") return a.userId;
    return null;
  },
});
