/**
 * AI players: when their turns happen, and how their decisions reach the game.
 *
 * An AI player is a `players` row with `ai` set (no account; the signed-in host who added it is responsible for it).
 * It plays the real game: every decision becomes registry commands dispatched as that player through the same
 * dispatcher, availability checks and presence gate as a person's (convex/commands.ts `dispatch`). Its requests are
 * built from its own seat's view (shared/ai.ts), so it can never know more than a person in its seat.
 *
 * The SERVER decides when a turn exists (no model ever polls):
 *   night  one PLAN turn per AI seat at the deal (a copier gets a second one after its copy is made);
 *   day    one live conversation (below);
 *   vote   one VOTE turn per AI seat.
 *
 * THE DAY IS TABLE TALK, as people have it: every message goes to everyone the moment it is said, and whoever speaks has
 * heard everything said before. One AI seat at a time has the FLOOR: it hears the whole talk and says one thing, or
 * lets it pass (which nobody sees). Then the floor goes to another seat with something new to answer, drawn at random,
 * likelier the more it has not answered and if it was named. If anyone speaks while a seat is still composing, its
 * words are NOT posted: it hears what was said and decides again (`land`). So no message is ever a commitment made in
 * ignorance of the ones before it, and nobody can lean on such a thing. Seats are never asked side by side for a
 * round of talk (owner, 24 Dec 2026: no mechanism that people talking at a table would not have). No cap on messages:
 * the discussion's clock ends the talk, or everyone being ready.
 *
 * No timing tells: who speaks next is the server's draw, not whose model was fastest (the 22 Nov runs showed liars
 * composing their first claim later). Where people sit at the table an answer also waits out a random pause. Votes
 * are released together, as hands go up together. Plans are not perceivable and apply at once.
 *
 * Drivers answer the turns (shared/ai.ts is the contract): the EXTERNAL runner (sim/ai-runner.ts, for simulations and
 * local play) claims turns over HTTP with the room's runner key; the SERVER driver (convex/aiServer.ts) is a Convex
 * action calling the Anthropic API, only where ANTHROPIC_API_KEY is set on the deployment.
 */
import { v } from "convex/values";
import { internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internalMutation } from "./recorded";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { AI_LIMITS, askedBy, commandsFor, mentions, parseDecision, spokenSeconds, type AiDecision, type AiTurnKind } from "../shared/ai";
import { secureRng, shuffle } from "../shared/engine";
import { rulesOf } from "../shared/settings";
import { gateOf } from "./presence";

/** A turn's answer window, and how long a seat keeps the floor. Deployment env vars lengthen them for simulations whose players answer slowly. */
const answerMs = () => Number(process.env.AI_ANSWER_MS) || AI_LIMITS.answerMs;
const floorMs = () => Number(process.env.AI_FLOOR_MS) || AI_LIMITS.floorMs;
import { loadScope, contextOf } from "./scope";
import type { Game } from "./game";
import { dispatch } from "./commands";
declare const process: { env: Record<string, string | undefined> };

/** The server driver is available exactly when the deployment has an Anthropic API key. */
export const serverDriverConfigured = () => !!process.env.ANTHROPIC_API_KEY;
/** Which driver answers this room's AI turns, or null when none can (no key on the server, no runner connected). */
export function aiDriver(room: Pick<Doc<"rooms">, "ai">): "server" | "external" | null {
  if (room.ai?.driver === "external") return "external";
  return serverDriverConfigured() ? "server" : null;
}
/** As often as a connected app sends its heartbeat (convex/presence.ts HEARTBEAT_MS; a literal: the import is circular). */
const PULSE_MS = 5_000;
const CLAIM_STALE_MS = 150_000;

type Turn = Doc<"aiTurns">;
const isAi = (p: Doc<"players"> | undefined | null) => !!p?.ai;

async function playersOf(ctx: QueryCtx, room: Id<"rooms">) {
  return ctx.db.query("players").withIndex("room", q => q.eq("room", room)).collect();
}
/** The AI seats of the game in progress, with their seat numbers. */
async function aiSeats(ctx: QueryCtx, room: Doc<"rooms">) {
  const game = room.game as Game | undefined;
  if (!game) return [];
  const players = await playersOf(ctx, room._id);
  return game.seats.flatMap((id, seat) => { const p = players.find(x => x._id === id); return p && isAi(p) ? [{ player: p, seat }] : []; });
}
async function turnsOf(ctx: QueryCtx, room: Doc<"rooms">) {
  return ctx.db.query("aiTurns").withIndex("room", q => q.eq("room", room._id).eq("round", room.round)).collect();
}
async function stateOf(ctx: MutationCtx, room: Doc<"rooms">): Promise<Doc<"aiState">> {
  const s = await ctx.db.query("aiState").withIndex("room", q => q.eq("room", room._id)).unique();
  if (s && s.round === room.round) return s;
  const fresh = { room: room._id, round: room.round, batch: 0 };
  if (s) { await ctx.db.replace(s._id, fresh); return { ...s, ...fresh, tickAt: undefined }; }
  const id = await ctx.db.insert("aiState", fresh);
  return (await ctx.db.get(id))!;
}
const gateOpen = (room: Doc<"rooms">, seat: number) => gateOf(room.game as Game, room.phase, rulesOf(room.settings.rules), seat, Date.now()).open;

/** Creates turns for these seats (a vote's are one batch, released together), and hands them to the server driver if it is the room's driver. */
async function ask(ctx: MutationCtx, room: Doc<"rooms">, kind: AiTurnKind, seats: { player: Doc<"players">; seat: number }[], deadline: number, opts: { batch?: number; quiet?: boolean; draft?: string; redrafts?: number } = {}) {
  if (!seats.length) return;
  const st = await stateOf(ctx, room);
  const batch = opts.batch ?? st.batch + 1;
  if (opts.batch === undefined) await ctx.db.patch(st._id, { batch });
  const now = Date.now();
  for (const s of seats) {
    const id = await ctx.db.insert("aiTurns", { room: room._id, round: room.round, player: s.player._id, seat: s.seat, kind, batch, status: "pending", createdAt: now, deadline, ...(opts.quiet ? { quiet: true } : {}), ...(opts.draft !== undefined ? { draft: opts.draft, redrafts: opts.redrafts } : {}) });
    if (kind === "speak") await ctx.scheduler.runAt(deadline, internal.ai.expire, { turn: id });
    if (aiDriver(room) === "server") await ctx.scheduler.runAfter(0, internal.aiServer.serve, { turn: id });
  }
  if (kind === "vote") await ctx.scheduler.runAt(deadline, internal.ai.release, { room: room._id, round: room.round, batch });
}

// ───────────── phase hooks (called by convex/commands.ts and convex/game.ts) ─────────────

/** The deal: one PLAN turn per AI seat; the pulse (heartbeats, deadlines) starts. */
export async function onNight(ctx: MutationCtx, room: Doc<"rooms">) {
  const seats = await aiSeats(ctx, room);
  if (!seats.length) return;
  for (const s of seats) await ctx.db.patch(s.player._id, { lastSeenAt: Date.now() });
  const game = room.game as Game;
  await stateOf(ctx, room);
  await ask(ctx, room, "plan", seats, game.planEndsAt - 1000, { batch: 0 });
  await ctx.scheduler.runAfter(PULSE_MS, internal.ai.pulse, { room: room._id, round: room.round });
}

/** Dawn: the talk begins. */
export async function onDay(ctx: MutationCtx, room: Doc<"rooms">) {
  const seats = (await aiSeats(ctx, room)).filter(s => gateOpen(room, s.seat));
  if (!seats.length) return;
  await soon(ctx, room);
}

/** The vote opens: one VOTE turn per AI seat (anyone still composing is too late, as at a table). */
export async function onVote(ctx: MutationCtx, room: Doc<"rooms">) {
  const seats = (await aiSeats(ctx, room)).filter(s => gateOpen(room, s.seat));
  for (const t of await turnsOf(ctx, room)) if (t.kind === "speak" && (t.status === "pending" || t.status === "claimed" || t.status === "answered")) await ctx.db.patch(t._id, { status: "dropped" });
  if (!seats.length) return;
  const game = room.game as Game;
  await ask(ctx, room, "vote", seats, game.voteEndsAt! - 1500);
}

/** The count: an AI seat that has not voted votes its last stated lean instead of at random (a standing instruction). */
export async function castLeans(_ctx: MutationCtx, room: Doc<"rooms">, game: Game) {
  const leans = game.aiLean ?? [];
  game.votes.forEach((vote, seat) => {
    const lean = leans[seat];
    if (vote === null && lean !== null && lean !== undefined && lean !== seat && lean >= 0 && lean < game.seats.length && gateOpen({ ...room, game }, seat)) game.votes[seat] = lean;
  });
}

/** The game is over: nothing more is asked; AI seats read as online again in the lobby. */
export async function onEnded(ctx: MutationCtx, room: Doc<"rooms">) {
  for (const t of await turnsOf(ctx, room)) if (t.status === "pending" || t.status === "claimed") await ctx.db.patch(t._id, { status: "dropped" });
  for (const p of await playersOf(ctx, room._id)) if (isAi(p) && p.lastSeenAt !== undefined) await ctx.db.patch(p._id, { lastSeenAt: undefined });
}

/** Something was said: once people have had a moment to take it in, the floor is open again. */
export async function onMessage(ctx: MutationCtx, room: Doc<"rooms">) {
  if (room.phase !== "day" || !(await aiSeats(ctx, room)).length) return;
  await soon(ctx, room);
}

// ───────────── the day's talk ─────────────

const messagesOf = (ctx: QueryCtx, room: Doc<"rooms">) => ctx.db.query("messages").withIndex("game", q => q.eq("room", room._id).eq("game", room.round)).collect();
/** Is a person (or a person's assistant) seated? Then the talk keeps a human pace. */
const peopleSeated = async (ctx: QueryCtx, room: Doc<"rooms">) => { const g = room.game as Game; return (await playersOf(ctx, room._id)).some(p => g.seats.includes(p._id) && !p.ai && !p.bot); };
const isOut = (t: Turn) => t.kind === "speak" && (t.status === "pending" || t.status === "claimed" || t.status === "answered");
/** Mentions of a seat by name or number in messages it has not heard. */
const addressed = (name: string, seat: number, texts: string[]) => texts.some(t => mentions(t, name, seat));
/** Seconds of talk left on the table clock, or null where the table has none (or a person sits there: they have the real one). */
async function talkLeft(ctx: QueryCtx, room: Doc<"rooms">): Promise<number | null> {
  const total = room.ai?.talkSeconds;
  if (!total || room.phase !== "day" || (await peopleSeated(ctx, room))) return null;
  return total - spokenSeconds((await messagesOf(ctx, room)).filter(m => m.phase === "day").map(m => m.text));
}

/** Offers the floor after `ms` (default: the table's breath). An offer already due sooner stands. */
async function soon(ctx: MutationCtx, room: Doc<"rooms">, ms?: number) {
  const now = Date.now(), at = now + (ms ?? ((await peopleSeated(ctx, room)) ? AI_LIMITS.breathMs : 0));
  const st = await stateOf(ctx, room);
  if (st.tickAt !== undefined && st.tickAt <= at && st.tickAt > now - 10_000) return;
  await ctx.db.patch(st._id, { tickAt: at });
  await ctx.scheduler.runAt(at, internal.ai.tick, { room: room._id, round: room.round, at });
}

export const tick = internalMutation({
  args: { room: v.id("rooms"), round: v.number(), at: v.number() },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room || room.round !== a.round || room.phase !== "day") return;
    const st = await stateOf(ctx, room);
    if (st.tickAt !== a.at) return; // an earlier offer took its place
    await ctx.db.patch(st._id, { tickAt: undefined });
    await offerFloor(ctx, room);
  },
});

/** Gives the floor to one AI seat, unless one has it. A seat that keeps it too long loses it, but may still finish (`land`). */
async function offerFloor(ctx: MutationCtx, room: Doc<"rooms">) {
  const game = room.game as Game, now = Date.now();
  const left = await talkLeft(ctx, room);
  if (left !== null && left <= 0) { // the discussion timer has run out: the vote opens, whoever was about to speak
    for (const s of await aiSeats(ctx, room)) if (!game.ready?.[s.seat]) await dispatchAs(ctx, room, s.player._id, "day.ready", { ready: true });
    return;
  }
  const turns = (await turnsOf(ctx, room)).filter(t => t.kind === "speak"), out = turns.filter(isOut);
  const held = Math.max(0, ...out.map(t => t.createdAt + floorMs() - now));
  if (held > 0) return soon(ctx, room, held);
  const msgs = await messagesOf(ctx, room);
  const seats = (await aiSeats(ctx, room)).filter(s => gateOpen(room, s.seat) && !out.some(t => t.seat === s.seat)).map(s => {
    const mine = turns.filter(t => t.seat === s.seat), last = mine[mine.length - 1];
    const heard = Math.max(0, ...mine.map(t => t.chatSeen ?? 0));
    const fresh = msgs.slice(heard).filter(m => m.player !== s.player._id).map(m => m.text);
    return { ...s, fresh, named: addressed(s.player.name, s.seat, fresh), ready: !!game.ready?.[s.seat], asked: mine.length, quietAsked: !!last?.quiet && (last.chatSeen ?? 0) >= msgs.length };
  });
  const able = seats.filter(s => s.asked < AI_LIMITS.runawayTurns);
  // A question put to someone by name is usually theirs to answer next, as at any table.
  const latest = msgs[msgs.length - 1];
  if (latest) {
    const all = await aiSeats(ctx, room), by = game.seats.findIndex(id => id === latest.player);
    const asked = askedBy(latest.text, by < 0 ? null : by, all.map(s => ({ seat: s.seat, name: s.player.name })));
    const next = able.filter(s => asked.includes(s.seat) && s.fresh.length);
    if (next.length && secureRng() < AI_LIMITS.answersNext) return giveFloor(ctx, room, next[Math.floor(secureRng() * next.length)], {});
  }
  const give = (s: typeof seats[number], opts: { quiet?: boolean } = {}) => giveFloor(ctx, room, s, opts);
  // Someone who has not spoken to what was said (or not been asked at all yet). A ready seat is left alone unless named or a good deal was said.
  const keen = able.filter(s => (s.ready ? s.named || s.fresh.length >= AI_LIMITS.readyStirs : !s.asked || s.fresh.length > 0));
  if (keen.length) {
    const weight = (s: typeof keen[number]) => (1 + s.fresh.length) * (s.named ? AI_LIMITS.namedWeight : 1);
    let r = secureRng() * keen.reduce((x, s) => x + weight(s), 0);
    return give(keen.find(s => (r -= weight(s)) < 0) ?? keen[keen.length - 1]);
  }
  if (out.length) return; // still composing: its answer, or its deadline, opens the floor again
  // Silence. Whoever is not ready may break it, once each; if nobody does, they have finished talking.
  const waiting = seats.filter(s => !s.ready), breakers = waiting.filter(s => !s.quietAsked && s.asked < AI_LIMITS.runawayTurns);
  if (breakers.length) return give(breakers[Math.floor(secureRng() * breakers.length)], { quiet: true });
  for (const s of waiting) await dispatchAs(ctx, room, s.player._id, "day.ready", { ready: true });
}
async function giveFloor(ctx: MutationCtx, room: Doc<"rooms">, s: { player: Doc<"players">; seat: number }, opts: { quiet?: boolean; draft?: string; redrafts?: number }) {
  await ask(ctx, room, "speak", [s], Math.min(Date.now() + answerMs(), (room.game as Game).dayEndsAt! - 1000), opts);
  await soon(ctx, room, floorMs());
}

/**
 * A seat's words reach the table, unless someone spoke since the talk it answers: then nothing of the answer is heard
 * or shown, and it decides again with the new talk in front of it. Among people who never pause it would never get a
 * word in, so there it speaks up after a few tries, as a slow typist does.
 */
async function land(ctx: MutationCtx, id: Id<"aiTurns">) {
  const t = await ctx.db.get(id);
  if (!t || t.status !== "answered") return;
  const room = await ctx.db.get(t.room);
  if (!room || room.round !== t.round) return;
  if (room.phase === "day") {
    const missed = (await messagesOf(ctx, room)).slice(t.chatSeen ?? 0).some(m => m.player !== t.player);
    if (missed && !((t.redrafts ?? 0) >= AI_LIMITS.redrafts && (await peopleSeated(ctx, room)))) {
      let say = "", lean: number | null = null;
      try { const d = commandsFor("speak", parseDecision("speak", t.answer)); lean = d.lean; say = d.now.length ? String(d.now.find(c => c.id === "chat.send")?.args.text ?? "(a power of yours)") : ""; } catch { /* an unusable answer says nothing */ }
      await ctx.db.patch(t._id, { status: "applied", unsaid: true, meta: { ...(t.meta ?? {}), posted: false } });
      if (lean !== null) await setLean(ctx, room, t.seat, lean);
      const p = await ctx.db.get(t.player);
      if (say && p && gateOpen(room, t.seat)) await giveFloor(ctx, room, { player: p, seat: t.seat }, { draft: say, redrafts: (t.redrafts ?? 0) + 1 });
      else await soon(ctx, room);
      return;
    }
  }
  await apply(ctx, id);
  const after = await ctx.db.get(t.room);
  if (after?.phase === "day" && after.round === t.round) await soon(ctx, after);
}
async function setLean(ctx: MutationCtx, room: Doc<"rooms">, seat: number, lean: number) {
  const game = room.game as Game;
  game.aiLean ??= game.seats.map(() => null);
  game.aiLean[seat] = lean;
  await ctx.db.patch(room._id, { game });
}

/** A speaking turn nobody answered in time is dropped, and the talk goes on. */
export const expire = internalMutation({
  args: { turn: v.id("aiTurns") },
  handler: async (ctx, a) => {
    const t = await ctx.db.get(a.turn);
    if (!t || (t.status !== "pending" && t.status !== "claimed")) return;
    await dropTurn(ctx, t, "not answered in time");
  },
});
async function dropTurn(ctx: MutationCtx, t: Turn, why: string) {
  await ctx.db.patch(t._id, { status: "dropped", errors: [...(t.errors ?? []), why] });
  const room = await ctx.db.get(t.room);
  if (t.kind === "speak" && room?.phase === "day" && room.round === t.round) await soon(ctx, room);
}

/** The votes are all in or past their deadline: release them together. */
export const release = internalMutation({
  args: { room: v.id("rooms"), round: v.number(), batch: v.number() },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room || room.round !== a.round) return;
    await releaseBatch(ctx, room, a.batch);
  },
});
async function releaseBatch(ctx: MutationCtx, room: Doc<"rooms">, batch: number) {
  const turns = (await turnsOf(ctx, room)).filter(t => t.batch === batch && t.kind !== "plan");
  if (!turns.length || turns.every(t => t.status === "applied" || t.status === "dropped")) return;
  const answered = shuffle(turns.filter(t => t.status === "answered"), secureRng);
  for (const t of turns) if (t.status === "pending" || t.status === "claimed") await ctx.db.patch(t._id, { status: "dropped", errors: [...(t.errors ?? []), "not answered in time"] });
  for (const t of answered) await apply(ctx, t._id);
}

export const post = internalMutation({ args: { turn: v.id("aiTurns") }, handler: (ctx, a) => land(ctx, a.turn) });

/** Applies an answered turn: its commands, dispatched as the AI player (refusals are recorded, not retried). */
async function apply(ctx: MutationCtx, id: Id<"aiTurns">) {
  const t = await ctx.db.get(id);
  if (!t || t.status !== "answered") return;
  const room = await ctx.db.get(t.room);
  if (!room || room.round !== t.round) return;
  const errors = [...(t.errors ?? [])];
  let posted = false;
  try {
    const d = parseDecision(t.kind, t.answer);
    const { now, ready, lean } = commandsFor(t.kind, d);
    const phaseOk = t.kind === "plan" ? room.phase === "night" : t.kind === "speak" ? room.phase === "day" : room.phase === "vote";
    if (!phaseOk) errors.push(`the phase is now ${room.phase}: nothing applied`);
    else {
      for (const c of now) {
        const r = await dispatchAs(ctx, room, t.player, c.id, c.args);
        if (r.error) errors.push(`${c.id}: ${r.error}`); else if (c.id === "chat.send" || c.id.startsWith("chat.")) posted = true;
      }
      const fresh = (await ctx.db.get(room._id))!;
      const game = fresh.game as Game;
      if (t.kind === "speak") {
        if (lean !== null) await setLean(ctx, fresh, t.seat, lean);
        if (ready) await dispatchAs(ctx, fresh, t.player, "day.ready", { ready: true });
        else if (!ready && game.ready?.[t.seat]) await dispatchAs(ctx, fresh, t.player, "day.ready", { ready: false });
      }
      if (t.kind === "plan") {
        // A copier that has just copied a card with steps of its own gets a second PLAN turn for them.
        const scope = await loadScope(ctx, { player: t.player }, fresh.code);
        const open = scope ? contextOf(scope).adoptOpen : [];
        const asked = (await turnsOf(ctx, fresh)).some(x => x.seat === t.seat && x.kind === "plan" && x._id !== t._id && x.createdAt >= t.createdAt);
        if (open.length && !asked && !(game.adoptPlans?.[t.seat]?.[open[0]] && Object.keys(game.adoptPlans[t.seat][open[0]]).length)) {
          const p = await ctx.db.get(t.player);
          await ctx.db.patch(t._id, { status: "applied", errors });
          await ask(ctx, fresh, "plan", [{ player: p!, seat: t.seat }], game.planEndsAt - 1000, { batch: 0 });
          return;
        }
        await dispatchAs(ctx, fresh, t.player, "night.ready", { ready: true });
      }
    }
  } catch (e) {
    errors.push((e as Error).message);
    if (t.kind === "plan") { const r = await ctx.db.get(room._id); if (r?.phase === "night") await dispatchAs(ctx, r, t.player, "night.ready", { ready: true }); }
  }
  await ctx.db.patch(t._id, { status: "applied", errors, meta: { ...(t.meta ?? {}), posted } });
}

/** One command as the AI player, through the dispatcher. A refusal comes back as `error`. */
async function dispatchAs(ctx: MutationCtx, room: Doc<"rooms">, player: Id<"players">, id: string, args: Record<string, unknown>): Promise<{ error?: string; result?: unknown }> {
  try { return { result: await dispatch(ctx, { player, ai: true }, room.code, id, args) }; } catch (e) { return { error: (e as { data?: string }).data ?? (e as Error).message }; }
}

// ───────────── heartbeats and deadlines ─────────────

/**
 * Every few seconds while a game with AI seats is under way: each AI seat whose gate is open sends the heartbeat a
 * connected person's app would (so a cut AI seat goes "offline" exactly as a person's would), and claims that a driver
 * took but never answered are given back. By day it also reopens the floor if nothing else has (a cut that ended).
 */
export const pulse = internalMutation({
  args: { room: v.id("rooms"), round: v.number() },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room || room.round !== a.round || room.phase === "lobby" || room.phase === "ended") return;
    for (const s of await aiSeats(ctx, room)) if (gateOpen(room, s.seat)) await ctx.db.patch(s.player._id, { lastSeenAt: Date.now() });
    for (const t of await turnsOf(ctx, room)) {
      if (t.status === "claimed" && Date.now() - (t.claimedAt ?? 0) > CLAIM_STALE_MS) await ctx.db.patch(t._id, { status: "pending", errors: [...(t.errors ?? []), "claim expired"] });
    }
    if (room.phase === "day") await soon(ctx, room);
    await ctx.scheduler.runAfter(PULSE_MS, internal.ai.pulse, a);
  },
});

// ───────────── the drivers' side: claim and answer ─────────────

/** The turns a driver may answer now, claimed for it. `rooms`: the rooms it serves; `turn`: one specific turn. */
export const claim = internalMutation({
  args: { rooms: v.optional(v.array(v.id("rooms"))), turn: v.optional(v.id("aiTurns")), by: v.string(), max: v.optional(v.number()) },
  handler: async (ctx, a) => {
    const now = Date.now();
    const candidates: Turn[] = [];
    if (a.turn) { const t = await ctx.db.get(a.turn); if (t) candidates.push(t); }
    for (const r of a.rooms ?? []) {
      const room = await ctx.db.get(r);
      if (room) candidates.push(...(await turnsOf(ctx, room)).filter(t => t.status === "pending"));
    }
    const out = [];
    for (const t of candidates.slice(0, a.max ?? 50)) {
      if (t.status !== "pending") continue;
      const room = await ctx.db.get(t.room);
      if (!room || room.round !== t.round || now > t.deadline) { await dropTurn(ctx, t, "expired before it was claimed"); continue; }
      // A seat that is cut off is not asked anything (a person's view is refused the same way).
      if (!gateOpen(room, t.seat)) { await dropTurn(ctx, t, "the seat is cut off"); continue; }
      const prior = (await turnsOf(ctx, room)).filter(x => x.seat === t.seat && x.status === "applied" && x._id !== t._id).sort((x, y) => (x.answeredAt ?? 0) - (y.answeredAt ?? 0));
      const last = prior[prior.length - 1];
      const scope = (await loadScope(ctx, { player: t.player }, room.code))!;
      const c = contextOf(scope);
      await ctx.db.patch(t._id, { status: "claimed", claimedAt: now, claimedBy: a.by });
      const left = await talkLeft(ctx, room);
      out.push({
        turn: t._id, kind: t.kind, code: room.code, player: t.player, seat: t.seat, deadline: t.deadline, tier: room.ai?.tier ?? "strong",
        notes: last?.notes ?? "", chatSeen: last?.chatSeen ?? 0,
        /** This seat's earlier turns of this game, for the conversation format (only turns with a recorded exchange). */
        prior: prior.filter(x => x.sent !== undefined && x.reply !== undefined).map(x => ({ user: x.sent!, reply: x.reply, seatBlock: x.seatBlock ?? "", chatSeen: x.chatSeen ?? 0 })),
        quiet: !!t.quiet, ...(t.draft !== undefined ? { draft: t.draft } : {}),
        ...(left !== null ? { talkLeft: left } : {}), ...(room.ai?.talkSeconds ? { talkSeconds: room.ai.talkSeconds } : {}),
        powers: c.phase === "day" ? powerTexts(c.chatPower) : [],
      });
    }
    return out;
  },
});
const powerTexts = (p: string | null): string[] => p === "signed" ? ['{"command":"chat.sendSigned","args":{"text":"<message>"}}: post one message sealed "the Signet" (your name is not shown)']
  : p === "report" ? ['{"command":"chat.sendReport","args":{"card":"<role id of one of the two cards you read>"}}: post your sealed Notary report']
  : p === "forge" ? ['{"command":"chat.forgeSeal","args":{"as":"signet","text":"<message>"}} or {"command":"chat.forgeSeal","args":{"as":"notary","seat":<a>,"seat2":<b>,"card":"<role id>"}}: post a forged seal']
  : [];

/** A driver's answer. Plans apply at once, votes wait for one another, spoken words are heard as they come. */
export const answer = internalMutation({
  args: { turn: v.id("aiTurns"), answer: v.any(), chatSeen: v.number(), meta: v.optional(v.any()), error: v.optional(v.string()),
    /** Conversation format: what was sent, the reply as given (kept unchanged for the next turn) and the seat block. */
    sent: v.optional(v.string()), reply: v.optional(v.any()), seatBlock: v.optional(v.string()) },
  handler: async (ctx, a) => {
    const t = await ctx.db.get(a.turn);
    if (!t || (t.status !== "claimed" && t.status !== "pending")) return { ok: false, reason: `turn is ${t?.status ?? "gone"}` };
    const room = await ctx.db.get(t.room);
    if (!room || room.round !== t.round) { await ctx.db.patch(t._id, { status: "dropped" }); return { ok: false, reason: "the game has moved on" }; }
    let notes = "", errors: string[] = a.error ? [a.error] : [];
    let parsed: unknown = a.answer;
    try { const d = parseDecision(t.kind, a.answer); notes = d.notes; parsed = d; } catch (e) { errors = [...errors, (e as Error).message]; }
    await ctx.db.patch(t._id, { status: "answered", answer: parsed, notes: notes.slice(0, 2000), chatSeen: a.chatSeen, answeredAt: Date.now(), meta: a.meta, errors, ...(a.sent !== undefined && a.reply !== undefined && a.reply !== null ? { sent: a.sent, reply: a.reply, seatBlock: a.seatBlock } : {}) });
    if (t.kind === "plan") { await apply(ctx, t._id); return { ok: true }; }
    if (t.kind === "speak") {
      // With people at the table, words come after a random pause from when the seat got the floor, so that how long its model took does not show.
      const [least, most] = AI_LIMITS.paceMs, talks = !!parsed && !!commandsFor("speak", parsed as AiDecision).now.length;
      const at = talks && !errors.length && (await peopleSeated(ctx, room)) ? t.createdAt + least + secureRng() * (most - least) : 0;
      if (at > Date.now()) await ctx.scheduler.runAt(at, internal.ai.post, { turn: t._id });
      else await land(ctx, t._id);
      return { ok: true };
    }
    const batch = (await turnsOf(ctx, room)).filter(x => x.batch === t.batch && x.kind === t.kind);
    if (batch.every(x => x._id === t._id || x.status === "answered" || x.status === "dropped" || x.status === "applied")) await releaseBatch(ctx, room, t.batch);
    return { ok: true };
  },
});

/** The rooms a runner key serves (sim/ai-runner.ts). */
export const roomsForRunner = internalQuery({
  args: { keyHash: v.string() },
  handler: async (ctx, a) => (await ctx.db.query("rooms").withIndex("runner", q => q.eq("ai.runnerKeyHash", a.keyHash)).collect()).map(r => r._id),
});

/** The game log of a finished game that only AI players sat in, for its runner to keep: a local server's own copy goes with it. With a person seated, never: it holds their private notes. */
export const finishedLog = internalQuery({
  args: { rooms: v.array(v.id("rooms")) },
  handler: async (ctx, a) => {
    for (const id of a.rooms) {
      const room = await ctx.db.get(id);
      if (room?.phase !== "ended" || (await aiSeats(ctx, room)).length !== (room.game as Game).seats.length) continue;
      return ctx.db.query("gameLog").withIndex("game", q => q.eq("room", id).eq("game", room.round)).collect();
    }
    return null;
  },
});

/** For the drivers and the result: every AI turn of a room's current or given round, with what it cost. */
export const turnsReport = internalQuery({
  args: { room: v.id("rooms"), round: v.optional(v.number()) },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room) return [];
    return (await ctx.db.query("aiTurns").withIndex("room", q => q.eq("room", room._id).eq("round", a.round ?? room.round)).collect())
      .map(t => ({ seat: t.seat, kind: t.kind, batch: t.batch, status: t.status, quiet: !!t.quiet, unsaid: !!t.unsaid, redrafts: t.redrafts ?? 0, createdAt: t.createdAt, answeredAt: t.answeredAt, meta: t.meta, errors: t.errors, answer: t.answer }));
  },
});

/** The room a turn belongs to (for the runner's authorisation), or null. */
export const turnRoom = internalQuery({
  args: { turn: v.string() },
  handler: async (ctx, a) => { const id = ctx.db.normalizeId("aiTurns", a.turn); const t = id && (await ctx.db.get(id)); return t ? t.room : null; },
});
