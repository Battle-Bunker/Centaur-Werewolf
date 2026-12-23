/**
 * Video and audio: the server's side (LiveKit). Three things live here and nowhere else:
 *
 *  - `accessOf`: may this member send or receive media right now. It is the presence gate (convex/presence.ts `gateOf`,
 *    the Hush) over the phase rule (shared/media.ts `mediaPolicy`). Tokens, the permission sync and the view all ask it.
 *  - `issueToken`: mints a short-lived LiveKit access token for the calling player only. Reached only through the
 *    dispatcher (the `media.join` command), so it sits behind the same authentication, availability check and gate as
 *    every other command. The API secret never leaves the server.
 *  - `reconcile`: an action that makes the LiveKit room match what `accessOf` says, through LiveKit's RoomService: a
 *    participant whose gate is closed (or who has left the room) is removed, and everyone else's publish and subscribe
 *    permissions are set to the phase's policy. It runs after every phase change and every cut, and every few seconds
 *    while a cut lasts. This is the server-side enforcement; the client only draws what follows from it.
 *
 * It is also where recording will start and stop (see "RECORDING HOOK" below and docs/design/video.md).
 * Without the three LIVEKIT_* environment variables all of this is inert and the game runs exactly as without video.
 */
import { ConvexError, v } from "convex/values";
import { internalAction, internalQuery, type MutationCtx } from "./_generated/server";
import { internalMutation } from "./recorded";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { mediaAccess, mediaConfig, mediaIdentity, mediaPolicy, mediaRoomName, mintAccessToken, mintServerToken, participantPermission, samePermission, TOKEN_TTL_S, type MediaPolicy, type ParticipantPermission, type RoomMeta } from "../shared/media";
import { rulesOf } from "../shared/settings";
import type { Game } from "./game";
import { gateOf, UNREACHABLE } from "./presence";
import type { Scope } from "./scope";

/** While a cut lasts, the LiveKit room is checked this often for the cut player having come back in. */
const SWEEP_MS = 1_000;
/** A seat whose gate opens within this time is no longer removed: a removal still on its way to LiveKit when the cut ends would put the returning player out a second time, which a real drop never does. */
const CLOSING_MS = 2_000;
/** A decision older than this is asked for again before a participant is removed on the strength of it. */
const STALE_MS = 300;
/** After a token is issued the room is synced again at these delays: soon (the holder has connected), and once the token can no longer be used. */
const AFTER_ISSUE_MS = [5_000, (TOKEN_TTL_S + 5) * 1000];

declare const process: { env: Record<string, string | undefined> };
const config = () => mediaConfig(process.env);
/** Whether this deployment has LiveKit set up at all. */
export const mediaConfigured = () => !!config();

/**
 * THE decision: may the member in `seat` (−1: not seated) send and receive media now, and what exactly. A closed gate
 * (the Hush's cut) closes everything; otherwise the phase rule applies. Before a deal everyone counts as a player.
 */
export function accessOf(room: Pick<Doc<"rooms">, "phase" | "settings" | "game">, seat: number, now: number): { open: boolean; policy: MediaPolicy } {
  const game = room.game as Game | undefined, rules = rulesOf(room.settings.rules);
  return mediaAccess(gateOf(game, room.phase, rules, seat, now).open, mediaPolicy({ phase: room.phase, seated: !game || seat >= 0, rules }));
}

/**
 * A LiveKit access token for the caller: this room only, identity = their player id, grants = `accessOf` now, good for
 * TOKEN_TTL_S seconds to connect with. Nothing is minted for a closed seat: it is refused in the words of an
 * unreachable server, like every other call (the dispatcher has refused it already; this is the second lock).
 */
export async function issueToken(ctx: MutationCtx, scope: Scope, via: "app" | "agent" | "ai") {
  // AI players have no camera or microphone, and never join the call.
  if (via === "ai") throw new ConvexError("AI players have no video or audio.");
  const cfg = config();
  if (!cfg) throw new ConvexError("Video is not set up on this server.");
  if (via === "agent") throw new ConvexError("An assistant has no camera or microphone: video is for the person at the app.");
  const { room, me, seat } = scope;
  const now = Date.now();
  const access = accessOf(room, seat, now);
  if (!access.open) throw new ConvexError(UNREACHABLE);
  const name = mediaRoomName(room._id), identity = mediaIdentity(me!._id);
  const token = await mintAccessToken(cfg, { identity, name: me!.name, room: name, policy: access.policy, meta: { player: me!._id, room: room._id, code: room.code }, now });
  // Remember that this room uses media, so phase changes know to sync it (and rooms that never did cost nothing).
  if (!room.mediaAt || now - room.mediaAt > 60_000) await ctx.db.patch(room._id, { mediaAt: now });
  // A token carries the grants of the moment it was minted. If the phase changes before its holder connects, the sync
  // run by that change does not see them yet; these runs do, and set their permission to what holds by then.
  for (const ms of AFTER_ISSUE_MS) await ctx.scheduler.runAfter(ms, internal.media.reconcile, { room: room._id });
  return { url: cfg.url, token, room: name, identity, expiresAt: now + TOKEN_TTL_S * 1000 };
}

/**
 * Keeps one browser's video diagnostics (src/app/mediaDiag.ts), one row per join, replaced as the call goes on. Only the
 * person at the app sends them; a malformed report is dropped rather than refused (nothing on screen waits for it).
 */
export async function saveReport(ctx: MutationCtx, scope: Scope, json: string, via: "app" | "agent" | "ai") {
  if (via !== "app" || !mediaConfigured()) return null;
  let report: Record<string, unknown>;
  try { report = JSON.parse(json); } catch { return null; }
  const session = typeof report.session === "string" ? report.session.slice(0, 16) : "";
  if (!session) return null;
  const problems = Array.isArray(report.problems) ? report.problems.map(String).slice(0, 12) : [];
  const row = { room: scope.room._id, player: scope.me!._id, session, at: Date.now(), summary: (`${scope.me!.name}: ${problems.join("; ") || "ok"}`).slice(0, 400), report: json };
  const old = await ctx.db.query("mediaReports").withIndex("session", q => q.eq("player", row.player).eq("session", session)).unique();
  if (old) await ctx.db.replace(old._id, row); else await ctx.db.insert("mediaReports", row);
  return null;
}

/**
 * Called by every mutation that changes who may send or receive: a phase change, a cut, someone leaving. Schedules
 * `reconcile`; does nothing when LiveKit is not configured or nobody in this room has ever joined the call.
 */
export async function syncMedia(ctx: MutationCtx, room: Pick<Doc<"rooms">, "_id" | "mediaAt">, opts: { sweep?: boolean } = {}) {
  if (!room.mediaAt || !mediaConfigured()) return;
  await ctx.scheduler.runAfter(0, internal.media.reconcile, { room: room._id, sweep: opts.sweep });
}

/**
 * For the camera bots (e2e/video-bots.cjs), run with a deploy key (`npx convex run media:cameraBots '{"code":"ABCD"}'`):
 * the LiveKit room of a play-test table and its bot seats. Marks the room as using video, so phase changes are synced
 * to LiveKit (and the bots' cameras close at night) even before any person joins the call.
 */
export const cameraBots = internalMutation({
  args: { code: v.string() },
  handler: async (ctx, a) => {
    const room = await ctx.db.query("rooms").withIndex("code", q => q.eq("code", a.code.trim().toUpperCase())).unique();
    if (!room) throw new ConvexError(`There is no room ${a.code}.`);
    if (!room.playtest) throw new ConvexError("Camera bots only sit at a play-test table.");
    const cfg = config();
    if (!cfg) throw new ConvexError("Video is not set up on this server.");
    const players = await ctx.db.query("players").withIndex("room", q => q.eq("room", room._id)).collect();
    await ctx.db.patch(room._id, { mediaAt: Date.now() });
    const game = room.game as Game | undefined;
    return {
      url: cfg.url, room: mediaRoomName(room._id), phase: room.phase,
      bots: players.filter(p => p.bot && !p.ai).map(p => ({ identity: mediaIdentity(p._id), name: p.name, policy: accessOf(room, game ? game.seats.indexOf(p._id) : -1, Date.now()).policy })),
    };
  },
});

/** What the LiveKit room should look like now: per member, in or out, and with which permission. Null: the room is gone. */
export const desired = internalQuery({
  args: { room: v.id("rooms"), now: v.number() },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room) return null;
    const game = room.game as Game | undefined;
    const players = await ctx.db.query("players").withIndex("room", q => q.eq("room", room._id)).collect();
    const members: Record<string, { open: boolean; remove: boolean; permission: ParticipantPermission }> = {};
    for (const p of players) {
      // AI players never join. Bots do not either, except at a play-test table, where camera bots
      // (e2e/video-bots.cjs) may sit in their seats to test the call with.
      if (p.ai || (p.bot && !room.playtest)) continue;
      const seat = game ? game.seats.indexOf(p._id) : -1;
      const access = accessOf(room, seat, a.now);
      // Out of the call: closed now, and still closed a moment from now.
      members[mediaIdentity(p._id)] = { open: access.open, remove: !access.open && !accessOf(room, seat, a.now + CLOSING_MS).open, permission: participantPermission(access.policy) };
    }
    const meta: RoomMeta = { room: room._id, code: room.code, round: room.round, phase: room.phase, at: a.now };
    return { members, meta, closed: Object.values(members).some(m => !m.open) };
  },
});

/** One call to LiveKit's RoomService (Twirp over HTTPS, JSON). Returns null when the room does not exist there. */
async function roomService(cfg: NonNullable<ReturnType<typeof config>>, name: string, method: string, body: Record<string, unknown>): Promise<Record<string, unknown> | null> {
  const res = await fetch(`${cfg.api}/twirp/livekit.RoomService/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${await mintServerToken(cfg, name, Date.now())}` },
    body: JSON.stringify(body),
  });
  if (res.status === 404) return null;
  // Never the request (it carries a token), only what LiveKit said.
  if (!res.ok) throw new Error(`LiveKit ${method} failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  return (await res.json()) as Record<string, unknown>;
}

/**
 * Make the LiveKit room match `desired`. Safe to run at any time and any number of times.
 * `sweep`: started by a cut; repeats every SWEEP_MS while any seat is closed, so a cut player who gets back in by any
 * means (a token minted a moment before the cut, a tampered client) is put out again within that time.
 */
export const reconcile = internalAction({
  args: { room: v.id("rooms"), sweep: v.optional(v.boolean()) },
  handler: async (ctx, a) => {
    const cfg = config();
    if (!cfg) return;
    const name = mediaRoomName(a.room);
    // What should be, asked again whenever the answer in hand has aged: LiveKit's calls can take seconds, and a seat
    // that has reopened meanwhile must not be removed on an old answer.
    let at = Date.now();
    let want = await ctx.runQuery(internal.media.desired, { room: a.room, now: at });
    const current = async () => {
      if (Date.now() - at > STALE_MS) { at = Date.now(); want = await ctx.runQuery(internal.media.desired, { room: a.room, now: at }); }
      return want;
    };
    const attempt = async (method: string, body: Record<string, unknown>) => {
      try { return await roomService(cfg, name, method, body); } catch (e) { console.error(String(e)); return null; }
    };
    if (!want) { await attempt("DeleteRoom", { room: name }); return; }
    // First, and without first asking who is there: every closed seat (the Hush) out, in one call each. A seat that
    // is not in the call answers "not found", which is fine. This is the step whose delay a cut player could use.
    await Promise.all(Object.entries(want.members).filter(([, m]) => m.remove).map(([identity]) => attempt("RemoveParticipant", { room: name, identity })));
    const listed = await attempt("ListParticipants", { room: name });
    const participants = (listed?.participants ?? []) as { identity: string; permission?: Record<string, unknown> }[];
    for (const p of participants) {
      const now = await current();
      if (!now) return;
      const m = now.members[p.identity];
      // Out: someone who is no longer a member of the room, or a closed seat that has come back in.
      if (!m || m.remove) await attempt("RemoveParticipant", { room: name, identity: p.identity });
      else if (m.open && !samePermission(p.permission, m.permission)) await attempt("UpdateParticipant", { room: name, identity: p.identity, permission: m.permission });
    }
    want = await current();
    if (!want) return;
    if (!a.sweep && participants.length) {
      // The game's public clock, on the LiveKit room: round and phase with the server time they were written at.
      await attempt("UpdateRoomMetadata", { room: name, metadata: JSON.stringify(want.meta) });
      // RECORDING HOOK. This is the one server-side point that sees every phase change with the room's participants in
      // hand. Recording starts here (a participant egress per member of `participants` when a round's night begins)
      // and stops here (when the phase is "ended" or "lobby"). See docs/design/video.md, "Recording plan".
    }
    if (a.sweep && want.closed) await ctx.scheduler.runAfter(SWEEP_MS, internal.media.reconcile, { room: a.room, sweep: true });
  },
});
