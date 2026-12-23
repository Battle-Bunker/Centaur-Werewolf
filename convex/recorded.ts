/**
 * Nothing about a game is lost. `mutation` and `internalMutation` here are Convex's own, with every change they make to
 * a game's tables (shared/gameLog.ts `LOGGED`) added to the `gameLog` table in the same transaction: one row per
 * transaction, never changed or deleted. Every mutation of this backend must be built with these (tests/game-log.test.ts
 * checks it), so a new command or field is recorded without anyone having to remember to.
 *
 * It imports nothing from this folder that itself defines mutations: they are built while modules load.
 *
 * The log holds everything hidden in a game. No player is ever served it: it is read with the deploy key, and by the
 * runner of a finished game that had only AI players (convex/ai.ts `finishedLog`).
 */
import { internalMutation as plainInternal, mutation as plain, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { BUILD_ID } from "../shared/buildId";
import { changeOf, clean, hashOf, LOGGED, ONLINE_TIMEOUT_MS, talkGame, type Act, type Change, type Json } from "../shared/gameLog";

type Db = MutationCtx["db"];
type Table = (typeof LOGGED)[number];
interface Touched { code: string; game: number; start?: { room: Json; players: { id: string; doc: Json }[] }; changes: Change[] }
interface Log { db: Db; rooms: Map<Id<"rooms">, Touched>; acts: Act[]; act?: number }
const LOGS = new WeakMap<object, Log>();

/** What `fn` changes is `act`'s doing: the dispatcher says which command, a timer that it ran out. */
export async function because<T>(ctx: MutationCtx, act: Act, fn: () => Promise<T>): Promise<T> {
  const log = LOGS.get(ctx);
  if (!log) return fn();
  const outer = log.act;
  log.act = log.acts.push(act) - 1;
  try { return await fn(); } finally { log.act = outer; }
}

const tableOf = (db: Db, id: string): Table | undefined => LOGGED.find(t => db.normalizeId(t, id));

/** The room's entry in this transaction, opened before its first change: the first of a game keeps the table as it stood. */
async function touch(log: Log, id: Id<"rooms">): Promise<Touched | null> {
  const known = log.rooms.get(id);
  if (known) return known;
  const room = await log.db.get(id);
  if (!room) return null;
  const game = talkGame(room);
  const players = room.logged === game ? [] : await log.db.query("players").withIndex("room", q => q.eq("room", id)).collect();
  const t: Touched = { code: room.code, game, changes: [], ...(room.logged === game ? {} : { start: { room: clean("rooms", room), players: players.map(p => ({ id: p._id, doc: clean("players", p) })) } }) };
  log.rooms.set(id, t);
  return t;
}

/** A heartbeat that is no part of a game: the player never went offline, or nothing is being played (an open tab beats for days). */
async function onlyAlive(db: Db, before: Doc<"players">, value: Json) {
  if (Object.keys(value).join() !== "lastSeenAt" || value.lastSeenAt === undefined) return false;
  if (before.lastSeenAt !== undefined && value.lastSeenAt - before.lastSeenAt < ONLINE_TIMEOUT_MS) return true;
  const phase = (await db.get(before.room))?.phase;
  return phase === "lobby" || phase === "ended";
}

function recordingDb(log: Log): Db {
  const { db } = log;
  // biome-ignore lint: the wrapped calls take any table's documents.
  const raw = db as any;
  const write = async (op: "patch" | "replace" | "delete", args: Json[]) => {
    // Convex takes (id, value) or (table, id, value).
    const id = args[op === "delete" ? args.length - 1 : args.length - 2] as string, table = tableOf(db, id);
    if (!table) return raw[op](...args);
    const before = await raw.get(id);
    if (!before || (op === "patch" && table === "players" && (await onlyAlive(db, before, args[args.length - 1])))) return raw[op](...args);
    const was = clean(table, before), room = await touch(log, table === "rooms" ? before._id : before.room);
    await raw[op](...args);
    const ops = changeOf(table, was, clean(table, await raw.get(id)));
    const act = log.act === undefined ? {} : { act: log.act };
    if (ops.length) room?.changes.push({ t: table, id, ...act, ops });
    // The deal: who is connected, which the lobby does not log.
    if (table === "rooms" && !was.game && room && (await db.get(id as Id<"rooms">))?.game)
      for (const p of await db.query("players").withIndex("room", q => q.eq("room", id as Id<"rooms">)).collect()) if (p.lastSeenAt !== undefined) room.changes.push({ t: "players", id: p._id, ...act, ops: [{ p: ["lastSeenAt"], v: p.lastSeenAt }] });
  };
  const insert = async (table: string, value: Json) => {
    const logged = (LOGGED as readonly string[]).includes(table);
    const room = logged && table !== "rooms" ? await touch(log, value.room) : null;
    const id = await raw.insert(table, value);
    if (!logged) return id;
    const change: Change = { t: table, id, ...(log.act === undefined ? {} : { act: log.act }), ops: changeOf(table, undefined, clean(table, value)) };
    if (table === "rooms") log.rooms.set(id, { code: value.code, game: talkGame(value), start: { room: undefined, players: [] }, changes: [change] });
    else room?.changes.push(change);
    return id;
  };
  return new Proxy(db, {
    get(target, key) {
      if (key === "insert") return insert;
      if (key === "patch" || key === "replace" || key === "delete") return (...args: Json[]) => write(key, args);
      const v = Reflect.get(target, key);
      return typeof v === "function" ? v.bind(target) : v;
    },
  });
}

async function recorded<T>(ctx: MutationCtx, fn: (ctx: MutationCtx) => Promise<T> | T): Promise<T> {
  const log: Log = { db: ctx.db, rooms: new Map(), acts: [] };
  const inner = { ...ctx, db: recordingDb(log) };
  LOGS.set(inner, log);
  const result = await fn(inner);
  for (const [id, t] of log.rooms) {
    if (!t.changes.length) continue;
    const room = await ctx.db.get(id);
    if (room && t.start) await ctx.db.patch(id, { logged: t.game });
    await ctx.db.insert("gameLog", { room: id, code: t.code, game: t.game, at: Date.now(), build: BUILD_ID, ...(t.start ? { start: t.start } : {}), acts: log.acts, changes: t.changes, hash: hashOf(clean("rooms", room)) });
  }
  return result;
}

// biome-ignore lint: a definition is passed through as it is, but for its handler.
const recording = (build: any) => (def: any) => build({ ...def, handler: (ctx: MutationCtx, args: unknown) => recorded(ctx, c => def.handler(c, args)) });
export const mutation = recording(plain) as typeof plain;
export const internalMutation = recording(plainInternal) as typeof plainInternal;
