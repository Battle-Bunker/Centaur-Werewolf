/**
 * The people who have signed in: one row each, made by Convex Auth's callbacks below and by nothing else. A row holds
 * what the table shows of a person, their Google display name and picture, taken from Google again at every sign-in.
 * No email address is kept. A row's id is the user id everything else is keyed by (`players.user`, `presets.owner`).
 *
 * Moving from Better Auth. People who signed in before Convex Auth had another user id, and their seats and presets
 * are keyed by it. The first time such a person signs in here, `createUser` finds their old id by their Google
 * account's subject id (the stable id Google gives an account, which both systems recorded; never by email or name)
 * and re-keys what is theirs: see `adopt`.
 */
import { vGoogleProfile } from "@convex-dev/auth/methods/google/server";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, query, type MutationCtx } from "./_generated/server";
import { getAuthUserId } from "@convex-dev/auth/server";

const method = v.object({ name: v.literal("google"), profile: vGoogleProfile });
const shown = (p: { name?: string; picture?: string }) => ({ name: p.name, image: p.picture && /^https:\/\//.test(p.picture) ? p.picture : undefined });

/**
 * Everything keyed by a person's old (Better Auth) user id becomes the new user's: their saved presets, their seats
 * (so a table they sat at is still theirs, host's seat included), the note a room keeps of whose preset it loaded,
 * and their assistants' account connections and room grants (so a connected assistant and its grants keep working).
 * An OAuth request approved but not yet exchanged lives minutes and is not moved: the client just signs in again.
 * Returns how much moved.
 */
async function adopt(ctx: MutationCtx, old: string, user: Id<"users">) {
  const presets = await ctx.db.query("presets").withIndex("owner", q => q.eq("owner", old)).collect();
  for (const p of presets) await ctx.db.patch(p._id, { owner: user });
  const seats = await ctx.db.query("players").withIndex("user", q => q.eq("user", old)).collect();
  for (const p of seats) {
    await ctx.db.patch(p._id, { user });
    const room = await ctx.db.get(p.room);
    if (room?.preset?.by === old) await ctx.db.patch(room._id, { preset: { ...room.preset, by: user } });
  }
  const credentials = await ctx.db.query("credentials").withIndex("user", q => q.eq("user", old)).collect();
  for (const c of credentials) await ctx.db.patch(c._id, { user });
  const grants = await ctx.db.query("grants").withIndex("user", q => q.eq("user", old)).collect();
  for (const g of grants) await ctx.db.patch(g._id, { user });
  return { presets: presets.length, seats: seats.length, credentials: credentials.length, grants: grants.length };
}

/** A Google account signing in for the first time under Convex Auth. */
export const createUser = internalMutation({
  args: { method },
  returns: v.id("users"),
  handler: async (ctx, { method }) => {
    const old = await ctx.runQuery(components.betterAuth.lookup.userIdForGoogle, { sub: method.profile.id });
    // An old id is adopted once: were it already taken, this account is simply new.
    const taken = old !== null && (await ctx.db.query("users").withIndex("movedFrom", q => q.eq("movedFrom", old)).first()) !== null;
    const user = await ctx.db.insert("users", { ...shown(method.profile), ...(old !== null && !taken ? { movedFrom: old } : {}) });
    if (old !== null && !taken) await adopt(ctx, old, user);
    return user;
  },
});

/** Every sign-in, the first included: the name and picture are brought up to date with Google's. */
export const onSignIn = internalMutation({
  args: { method, userId: v.id("users") },
  returns: v.null(),
  handler: async (ctx, { method, userId }) => {
    const now = shown(method.profile), user = await ctx.db.get(userId);
    if (user && (user.name !== now.name || user.image !== now.image)) await ctx.db.patch(userId, { name: now.name, image: now.image });
    return null;
  },
});

/** The signed-in person's own name and picture, for their account control. Null when nobody is signed in. */
export const me = query({
  args: {},
  handler: async ctx => {
    const id = await getAuthUserId(ctx);
    const user = id && (await ctx.db.get(id));
    return user ? { name: user.name ?? null, image: user.image ?? null } : null;
  },
});
