/**
 * The game log's format (convex/recorded.ts writes it, schema `gameLog`): every change to a table's stored state, in
 * order, so that a finished game can be rebuilt exactly as it was at any moment (docs/architecture.md, "The game log").
 * Pure, so the server, the tests and the game database (sim/gamedb) share it.
 *
 * The log holds states, not only decisions. Replaying a game therefore never runs the rules again, and an old game
 * replays the same after any later change to the rules or the cards.
 */
import { fnv } from "./fingerprint";

// biome-ignore lint: documents of any table.
export type Json = any;
/** Set the value at a path; without `v` the value is gone. The empty path is the whole document. `kept`: too large to repeat here, so it stays on its own row. */
export interface Op { p: (string | number)[]; v?: Json; kept?: boolean }
/** One document's change. `act`: which of the entry's acts made it (absent: the server by itself). */
export interface Change { t: string; id: string; act?: number; ops: Op[] }
/** What somebody (or a timer) did: a command as it was sent. */
export interface Act { id: string; via: string; seat?: number; player?: string; args?: Json }
/** One transaction. A game's first entry carries the table as it stood before it. */
export interface Entry {
  room: string; code: string; game: number; at: number; build: string;
  start?: { room: Json; players: { id: string; doc: Json }[] };
  acts: Act[]; changes: Change[];
  /** The hash of the room after this entry ("" once it is deleted): replaying checks itself against it at every step. */
  hash: string;
}

/**
 * The game a room's changes and table talk belong to right now. A game is numbered by its deal (`round`); the lobby
 * already belongs to the game that follows, so the talk starts afresh the moment the table returns to the lobby (play
 * again or abandon), and the result screen keeps the talk of the game just finished until then.
 */
export const talkGame = (room: { round: number; phase: string }) => room.round + (room.phase === "lobby" ? 1 : 0);
/** A seat with no heartbeat for this long shows as offline: about three missed heartbeats, as a real drop would take. */
export const ONLINE_TIMEOUT_MS = 16_000;

/** The tables whose every change is logged. */
export const LOGGED = ["rooms", "players", "messages", "suspicions", "aiTurns"] as const;
/** Not part of a game: secrets, and bookkeeping that changes with no one doing anything. */
const LEFT_OUT: Record<string, string[]> = { rooms: ["mediaAt", "logged"], players: ["token"] };
/** An AI turn's full prompt and reply stay on its own row (never deleted): the log only says that they were set. */
const KEPT: Record<string, string[]> = { aiTurns: ["sent", "reply", "seatBlock"] };

const isObj = (x: unknown): x is Record<string, Json> => typeof x === "object" && x !== null && !Array.isArray(x);
/** A document as the log holds it: its own copy, without the database's fields, secrets and bookkeeping. */
export function clean(table: string, doc: Json): Json {
  if (!doc) return undefined;
  const out: Json = {};
  for (const [k, v] of Object.entries(doc)) if (v !== undefined && !k.startsWith("_") && !LEFT_OUT[table]?.includes(k)) out[k] = structuredClone(v);
  if (table === "rooms" && out.ai) delete out.ai.runnerKeyHash;
  return out;
}

/** JSON with sorted keys: the same text for the same value, whatever order a database returns its keys in. */
export const canonicalJson = (x: Json): string =>
  Array.isArray(x) ? `[${x.map(y => canonicalJson(y ?? null)).join()}]`
  : isObj(x) ? `{${Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(x[k])}`).join()}}`
  : JSON.stringify(x);
export const hashOf = (doc: Json): string => { if (doc === undefined) return ""; const s = canonicalJson(doc); return `${fnv(s)}${fnv(s, 0x12345678)}`; };

/** What turns `a` into `b`. */
export function diff(a: Json, b: Json, p: Op["p"] = []): Op[] {
  if (a === b) return [];
  if (b === undefined) return [{ p }];
  if (isObj(a) && isObj(b)) return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap(k => diff(a[k], b[k], [...p, k]));
  if (Array.isArray(a) && Array.isArray(b) && b.length >= a.length) return b.flatMap((y, i) => diff(a[i], y, [...p, i]));
  return canonicalJson(a) === canonicalJson(b) ? [] : [{ p, v: b }];
}
/** `diff` for a table's documents: the values that stay on their own row are named, not repeated. */
export const changeOf = (table: string, before: Json, after: Json): Op[] => {
  const kept = KEPT[table] ?? [];
  const without = (d: Json) => (d && kept.length ? Object.fromEntries(Object.entries(d).filter(([k]) => !kept.includes(k))) : d);
  return [...diff(without(before), without(after)), ...kept.filter(k => after?.[k] !== undefined && canonicalJson(after[k]) !== canonicalJson(before?.[k] ?? null)).map(k => ({ p: [k], kept: true }))];
};
/** The document after `ops`. The one given is left as it was. */
export function apply(doc: Json, ops: Op[]): Json {
  let out = structuredClone(doc);
  for (const { p, v, kept } of ops) {
    if (kept) continue;
    if (!p.length) { out = structuredClone(v); continue; }
    let at = out;
    for (const k of p.slice(0, -1)) at = at[k];
    const last = p[p.length - 1];
    if (v === undefined) delete at[last]; else at[last] = structuredClone(v);
  }
  return out;
}

/** Everything stored about a game at one moment: per table, id → document. */
export type State = Record<(typeof LOGGED)[number], Record<string, Json>>;
export interface Frame { entry: Entry; state: State; room: Json }

/**
 * A game's entries (in the order written) as the states after each of them. Throws where the log does not add up: a
 * missing first entry, or a room that is not the one the server had.
 */
export function* replay(entries: Entry[]): Generator<Frame> {
  const first = entries[0];
  if (!first) return;
  if (!first.start) throw new Error(`${first.code} game ${first.game}: the log does not start at the beginning.`);
  let state: State = { rooms: {}, players: {}, messages: {}, suspicions: {}, aiTurns: {} };
  for (const [n, entry] of entries.entries()) {
    state = { ...state };
    // Later than first only where a log recovered from before 24 December 2026 meets the app's own: what changed between them is in neither.
    if (entry.start) Object.assign(state, { rooms: entry.start.room ? { [entry.room]: entry.start.room } : {}, players: Object.fromEntries(entry.start.players.map(p => [p.id, p.doc])) });
    for (const c of entry.changes) {
      const t = c.t as keyof State, doc = apply(state[t][c.id], c.ops), { [c.id]: _was, ...others } = state[t];
      state[t] = doc === undefined ? others : { ...state[t], [c.id]: doc };
    }
    const room = state.rooms[first.room];
    if (hashOf(room) !== entry.hash) throw new Error(`${entry.code} game ${entry.game}: entry ${n} does not give the state the server had.`);
    yield { entry, state, room };
  }
}
