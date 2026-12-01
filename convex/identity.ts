/**
 * Who is calling: the signed-in person behind an app call. Every public function resolves its caller here, so the
 * rule lives in one place: a person is a Google account signed in through Better Auth (convex/userAuth.ts), whose
 * verified JWT Convex hands over as `ctx.auth.getUserIdentity()`. Its subject (the Better Auth user id) is what a
 * player row is bound to (`players.user`). The JWT carries a name and a picture and no email address.
 *
 * The development bypass. Play-tests, the sim/ harness and the end-to-end scripts cannot sign in with Google, so a
 * backend may accept the `token` argument of `commands:run` and of the room queries as the caller's identity
 * (user id `dev:<token>`). It is decided here, on the server, and needs BOTH:
 *   - the Convex environment variable AUTH_DEV_BYPASS set to exactly "1", and
 *   - the backend's own site URL being a loopback address (a local `convex dev` backend).
 * A client cannot turn it on, and on a cloud deployment it stays off even if the variable were set by mistake. When
 * it is off, `token` carries no authority: it is ignored and only the Google session counts. The same holds for
 * `devName` on `commands:run`: under the bypass it names the development user (the harness names its seats with it);
 * anywhere else it is ignored, and a person's name comes from their account alone.
 */
import type { Auth } from "convex/server";
import { internalMutation, query } from "./_generated/server";
import { v } from "convex/values";
import { site } from "./mcp";

declare const process: { env: Record<string, string | undefined> };

/** The person calling. `id` is what `players.user` holds. */
export interface User { id: string; name?: string; image?: string }

export const SIGNED_OUT = "Sign in to play: every seat belongs to a signed-in Google account.";

const loopback = (url: string) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(url);
export const devBypass = () => process.env.AUTH_DEV_BYPASS === "1" && loopback(site());
/** Google sign-in can work only with all three set (docs/auth.md). Without them the app says so instead of failing. */
export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.BETTER_AUTH_SECRET);

/**
 * The caller, or null when nobody is signed in. `token` counts only under the development bypass, and so does
 * `devName`: the name a script gives its development user, since such a user has no account to take one from.
 */
export async function userOf(ctx: { auth: Auth }, token?: string, devName?: string): Promise<User | null> {
  if (token && devBypass()) return token.length >= 16 ? { id: `dev:${token}`, name: devName } : null;
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  // Convex passes a custom JWT's claims through under their own names: the picture arrives as `picture`.
  const picture = identity.pictureUrl ?? identity.picture;
  return { id: identity.subject, name: identity.name ?? undefined, image: typeof picture === "string" && /^https:\/\//.test(picture) ? picture : undefined };
}

/**
 * The name a person is seated under. It is not theirs to choose: it is their account's whole display name, as Google
 * gives it (surrounding and repeated spaces removed), or "Player" when the account has none. Nothing is shortened and
 * nothing is ever derived from an email address. Only when someone at the table already shows the identical name is a
 * number added to the later one ("Sam Kim 2"), so votes, chat and logs stay unambiguous. A development user has no
 * account: they are "Dev 1", "Dev 2", or the name their script gave (`devName`, below).
 */
export const NAME_MAX = 80;
export function accountName(user: User, taken: string[]): string {
  const full = (user.name ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, NAME_MAX).trim();
  const has = (n: string) => taken.includes(n);
  const numbered = !full && user.id.startsWith("dev:");
  const base = full || (numbered ? "Dev" : "Player");
  if (!numbered && !has(base)) return base;
  for (let i = numbered ? 1 : 2; ; i++) if (!has(`${base} ${i}`)) return `${base} ${i}`;
}
/** Whether `name` is what `accountName` gives this person at some table: their name, or their name with a duplicate's number. */
export function isAccountNameOf(user: User, name: string): boolean {
  const base = accountName(user, []);
  return name === base || (name.startsWith(`${base} `) && /^[1-9]\d*$/.test(name.slice(base.length + 1)));
}

/** What the sign-in screen needs to know before anyone is signed in. Nothing here is secret. */
export const status = query({
  args: {},
  handler: async () => ({ google: googleConfigured(), devBypass: devBypass() }),
});

/**
 * Rooms from before accounts: no person in them is bound to a user, so nobody can sit in their seats again. Removes
 * up to `limit` of them with their players, chat and assistant connections, and says how many; run it until it
 * answers 0 (`npx convex run identity:removeLegacyRooms`). Never runs by itself.
 */
export const removeLegacyRooms = internalMutation({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    let removed = 0;
    for await (const room of ctx.db.query("rooms")) {
      if (removed >= (limit ?? 25)) break;
      const players = await ctx.db.query("players").withIndex("room", q => q.eq("room", room._id)).collect();
      if (players.some(p => p.user)) continue;
      for (const p of players) {
        for (const c of await ctx.db.query("credentials").withIndex("player", q => q.eq("player", p._id)).collect()) await ctx.db.delete(c._id);
        await ctx.db.delete(p._id);
      }
      for (const m of await ctx.db.query("messages").withIndex("room", q => q.eq("room", room._id)).collect()) await ctx.db.delete(m._id);
      await ctx.db.delete(room._id);
      removed++;
    }
    return { removed };
  },
});
