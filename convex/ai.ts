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
 *   day    speaking ROUNDS: a batch of SPEAK turns for the AI seats that have something new to answer, asked a few
 *          seconds after the table goes quiet (debounce), capped per seat and per game; an opening-statement round
 *          first under that rule;
 *   vote   one VOTE turn per AI seat.
 * Every perceivable effect of a round (messages, ready marks, votes) is released only when the WHOLE round is in (or
 * its deadline passes), in a random order and at a fixed spacing, so how long one model took never reaches the table
 * (the 22 Nov runs showed liars composing their first claim later). Plans are not perceivable and apply at once.
 *
 * Drivers answer the turns (shared/ai.ts is the contract): the EXTERNAL runner (sim/ai-runner.ts, for simulations and
 * local play) claims turns over HTTP with the room's runner key; the SERVER driver (convex/aiServer.ts) is a Convex
 * action calling the Anthropic API, only where ANTHROPIC_API_KEY is set on the deployment.
 */
import { v } from "convex/values";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { AI_LIMITS, commandsFor, parseDecision, type AiTurnKind } from "../shared/ai";
import { secureRng, shuffle } from "../shared/engine";
import { rulesOf } from "../shared/settings";
import { gateOf } from "./presence";

/** A round's answer window. AI_BATCH_MS (a deployment env var) lengthens it for simulations whose players answer slowly. */
const batchMs = () => Number(process.env.AI_BATCH_MS) || AI_LIMITS.batchMs;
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
  const fresh = { room: room._id, round: room.round, batch: 0, open: false, dayBatches: 0 };
  if (s) { await ctx.db.replace(s._id, fresh); return { ...s, ...fresh, tickAt: undefined }; }
  const id = await ctx.db.insert("aiState", fresh);
  return (await ctx.db.get(id))!;
}
const gateOpen = (room: Doc<"rooms">, seat: number) => gateOf(room.game as Game, room.phase, rulesOf(room.settings.rules), seat, Date.now()).open;

/** Creates turns for these seats as one batch, and hands them to the server driver if it is the room's driver. */
async function ask(ctx: MutationCtx, room: Doc<"rooms">, kind: AiTurnKind, seats: { player: Doc<"players">; seat: number }[], deadline: number, opts: { opening?: boolean; batch?: number } = {}) {
  if (!seats.length) return;
  const st = await stateOf(ctx, room);
  const batch = opts.batch ?? st.batch + 1;
  if (opts.batch === undefined) await ctx.db.patch(st._id, { batch, open: kind !== "plan" });
  const now = Date.now();
  for (const s of seats) {
    const id = await ctx.db.insert("aiTurns", { room: room._id, round: room.round, player: s.player._id, seat: s.seat, kind, batch, status: "pending", createdAt: now, deadline, ...(opts.opening ? { opening: true } : {}) });
    if (aiDriver(room) === "server") await ctx.scheduler.runAfter(0, internal.aiServer.serve, { turn: id });
  }
  if (kind !== "plan") await ctx.scheduler.runAt(deadline, internal.ai.release, { room: room._id, round: room.round, batch });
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

/** Dawn: the opening-statement round (under that rule) or the first speaking round. */
export async function onDay(ctx: MutationCtx, room: Doc<"rooms">) {
  const seats = (await aiSeats(ctx, room)).filter(s => gateOpen(room, s.seat));
  if (!seats.length) return;
  const game = room.game as Game;
  const opening = !!game.opening && !game.opening.done;
  const st = await stateOf(ctx, room);
  await ctx.db.patch(st._id, { dayBatches: 1 });
  await ask(ctx, room, "speak", seats, Math.min(Date.now() + batchMs(), opening ? game.opening!.until - 500 : game.dayEndsAt! - 2000), { opening });
}

/** The vote opens: one VOTE turn per AI seat (any round still out is abandoned). */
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

/** Something was said: unless a round is out, ask the next one once the table has been quiet for a moment. */
export async function onMessage(ctx: MutationCtx, room: Doc<"rooms">) {
  if (room.phase !== "day" || !(await aiSeats(ctx, room)).length) return;
  const st = await stateOf(ctx, room);
  if (st.open) return;
  const at = Date.now() + AI_LIMITS.debounceMs;
  await ctx.db.patch(st._id, { tickAt: at });
  await ctx.scheduler.runAt(at, internal.ai.tick, { room: room._id, round: room.round, at });
}

// ───────────── the day's rounds ─────────────

/** Mentions of a seat by name or number in messages it has not seen. */
const addressed = (name: string, seat: number, texts: string[]) => texts.some(t => t.toLowerCase().includes(name.toLowerCase()) || t.includes(`seat ${seat}`));

export const tick = internalMutation({
  args: { room: v.id("rooms"), round: v.number(), at: v.number() },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room || room.round !== a.round || room.phase !== "day") return;
    const st = await stateOf(ctx, room);
    if (st.open || st.tickAt !== a.at) return; // superseded by a later message, or a round is out
    const game = room.game as Game;
    if (game.opening && !game.opening.done) return;
    const seats = await aiSeats(ctx, room);
    const turns = (await turnsOf(ctx, room)).filter(t => t.kind === "speak");
    const msgs = await ctx.db.query("messages").withIndex("game", q => q.eq("room", room._id).eq("game", room.round)).collect();
    const eligible: typeof seats = [];
    const done: typeof seats = [];
    for (const s of seats) {
      if (!gateOpen(room, s.seat)) continue;
      const mine = turns.filter(t => t.seat === s.seat);
      const posted = mine.filter(t => t.meta?.posted).length;
      const seen = Math.max(0, ...mine.map(t => t.chatSeen ?? 0));
      const fresh = msgs.slice(seen).filter(m => m.player !== s.player._id);
      const capped = mine.length >= AI_LIMITS.seatTurns || posted >= AI_LIMITS.seatMessages || st.dayBatches >= AI_LIMITS.dayBatches;
      const ready = !!game.ready?.[s.seat];
      if (capped || !fresh.length) { if (!ready) done.push(s); continue; }
      if (ready && !addressed(s.player.name, s.seat, fresh.map(m => m.text))) continue;
      eligible.push(s);
    }
    if (eligible.length) {
      await ctx.db.patch(st._id, { dayBatches: st.dayBatches + 1, tickAt: undefined });
      await ask(ctx, room, "speak", eligible, Math.min(Date.now() + batchMs(), game.dayEndsAt! - 2000));
      return;
    }
    // Nothing new to answer (or out of turns): those seats have finished talking.
    for (const s of done) await dispatchAs(ctx, room, s.player._id, "day.ready", { ready: true });
  },
});

/** A round is complete or past its deadline: release its answers together, in a random order, evenly spaced. */
export const release = internalMutation({
  args: { room: v.id("rooms"), round: v.number(), batch: v.number() },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room || room.round !== a.round) return;
    await releaseBatch(ctx, room, a.batch);
  },
});
async function releaseBatch(ctx: MutationCtx, room: Doc<"rooms">, batch: number) {
  const st = await stateOf(ctx, room);
  const turns = (await turnsOf(ctx, room)).filter(t => t.batch === batch && t.kind !== "plan");
  if (!turns.length || turns.every(t => t.status === "applied" || t.status === "dropped")) return;
  const answered = shuffle(turns.filter(t => t.status === "answered"), secureRng);
  for (const t of turns) if (t.status === "pending" || t.status === "claimed") await ctx.db.patch(t._id, { status: "dropped", errors: [...(t.errors ?? []), "not answered before the round's deadline"] });
  if (st.batch === batch) await ctx.db.patch(st._id, { open: false });
  if (turns[0].kind === "vote") { for (const t of answered) await apply(ctx, t._id); return; }
  answered.forEach((t, i) => void ctx.scheduler.runAfter(i * AI_LIMITS.postSpacingMs, internal.ai.post, { turn: t._id }));
  // The next round is asked after the last of these is posted and the table has had a moment (onMessage re-arms it).
  const at = Date.now() + answered.length * AI_LIMITS.postSpacingMs + AI_LIMITS.debounceMs;
  await ctx.db.patch(st._id, { open: false, tickAt: at });
  await ctx.scheduler.runAt(at, internal.ai.tick, { room: room._id, round: room.round, at });
}

export const post = internalMutation({ args: { turn: v.id("aiTurns") }, handler: (ctx, a) => apply(ctx, a.turn) });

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
        if (lean !== null) { game.aiLean ??= game.seats.map(() => null); game.aiLean[t.seat] = lean; await ctx.db.patch(fresh._id, { game }); }
        if (ready && !t.opening) await dispatchAs(ctx, fresh, t.player, "day.ready", { ready: true });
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
 * took but never answered are given back.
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
      if (!room || room.round !== t.round || now > t.deadline) { await ctx.db.patch(t._id, { status: "dropped", errors: ["expired before it was claimed"] }); continue; }
      // A seat that is cut off is not asked anything (a person's view is refused the same way).
      if (!gateOpen(room, t.seat)) { await ctx.db.patch(t._id, { status: "dropped", errors: ["the seat is cut off"] }); continue; }
      const prior = (await turnsOf(ctx, room)).filter(x => x.seat === t.seat && x.status === "applied" && x._id !== t._id).sort((x, y) => (x.answeredAt ?? 0) - (y.answeredAt ?? 0));
      const last = prior[prior.length - 1];
      const speaks = (await turnsOf(ctx, room)).filter(x => x.seat === t.seat && x.kind === "speak");
      const scope = (await loadScope(ctx, { player: t.player }, room.code))!;
      const c = contextOf(scope);
      await ctx.db.patch(t._id, { status: "claimed", claimedAt: now, claimedBy: a.by });
      out.push({
        turn: t._id, kind: t.kind, code: room.code, player: t.player, seat: t.seat, opening: !!t.opening, deadline: t.deadline, tier: room.ai?.tier ?? "strong",
        notes: last?.notes ?? "", chatSeen: last?.chatSeen ?? 0,
        /** This seat's earlier turns of this game, for the conversation format (only turns with a recorded exchange). */
        prior: prior.filter(x => x.sent !== undefined && x.reply !== undefined).map(x => ({ user: x.sent!, reply: x.reply, seatBlock: x.seatBlock ?? "", chatSeen: x.chatSeen ?? 0 })),
        turnsLeft: Math.max(0, AI_LIMITS.seatTurns - speaks.length), messagesLeft: Math.max(0, AI_LIMITS.seatMessages - speaks.filter(x => x.meta?.posted).length),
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

/** A driver's answer. Plans apply at once; spoken words and votes wait for their round. */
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

/** For the drivers and the result: every AI turn of a room's current or given round, with what it cost. */
export const turnsReport = internalQuery({
  args: { room: v.id("rooms"), round: v.optional(v.number()) },
  handler: async (ctx, a) => {
    const room = await ctx.db.get(a.room);
    if (!room) return [];
    return (await ctx.db.query("aiTurns").withIndex("room", q => q.eq("room", room._id).eq("round", a.round ?? room.round)).collect())
      .map(t => ({ seat: t.seat, kind: t.kind, batch: t.batch, status: t.status, opening: !!t.opening, createdAt: t.createdAt, answeredAt: t.answeredAt, meta: t.meta, errors: t.errors, answer: t.answer }));
  },
});

/** The room a turn belongs to (for the runner's authorisation), or null. */
export const turnRoom = internalQuery({
  args: { turn: v.string() },
  handler: async (ctx, a) => { const id = ctx.db.normalizeId("aiTurns", a.turn); const t = id && (await ctx.db.get(id)); return t ? t.room : null; },
});
