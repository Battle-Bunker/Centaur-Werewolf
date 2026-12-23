/** The game document held in `rooms.game`, and the night/day/vote transitions shared by commands and timers. */
import type { MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { dawn, daySwap, heldRoles, isPhoenix, orderOf, resolveNight, resolveVote, secureRng, seededRng, shapeOf, type Rng, type GameState, type LogEntry, type NightSeat, type Outcome, type Plan, type Progress } from "../shared/engine";
import type { RoleId } from "../shared/roles";
import { fnv, scenarioFingerprint } from "../shared/fingerprint";
export { fnv };
import type { SeatEffect } from "./presence";
import { syncMedia } from "./media";
import { castLeans, onDay, onEnded, onMessage, onVote } from "./ai";

export interface Game {
  /** Seat → player, clockwise. */
  seats: Id<"players">[];
  state: GameState;
  /**
   * The night is one planning phase for everyone, then resolves at once (shared/engine.ts `resolveNight`): when
   * planning began and when it ends. The order the night resolves in is `state.order`.
   */
  planStartsAt: number;
  planEndsAt: number;
  /** Seats that have said they are done planning. Never shown to other players. */
  planReady: boolean[];
  plans: Plan[];
  progress: Progress[];
  /** Copiers: a plan per role they may become, and the adopted script's progress. */
  adoptPlans?: Record<RoleId, Plan>[];
  adoptProgress?: (Progress | null)[];
  log: LogEntry[];
  dayEndsAt?: number;
  /** Opening statements (rule openingStatements): held, unseen by others, until all are in or the window ends; then posted in seat order. */
  opening?: { until: number; done: boolean; statements: ({ text: string; name: string; player: Id<"players">; via: "app" | "agent" | "ai" } | null)[] };
  voteEndsAt?: number;
  /** Discussion: seats that have said they are ready to vote. Public. */
  ready: boolean[];
  votes: (number | null)[];
  /** Seats whose vote was cast for them at random. */
  forcedVotes: number[];
  /** Seats that have spent their dealt card's once-per-game chat power. */
  chatUsed: boolean[];
  /** Seats that have spent their dealt card's once-per-game day power (the Hush's cut). */
  powerUsed?: boolean[];
  /** Time-limited status effects on seats (convex/presence.ts). Secret until the game ends. */
  seatEffects?: SeatEffect[];
  /** The Moon-Thief's queued swap: two seats, and the seat that queued it. Secret until the game ends. */
  daySwap?: { a: number; b: number; by: number } | null;
  /** The seed of this game's seating and shuffle. Shown only after the game ends. */
  dealSeed?: number;
  /** The deal was fixed at a play-test table. */
  fixed?: boolean;
  /** Play-test replay: seeds every random draw of the night and the count. */
  nightSeed?: number;
  /** A canonical fingerprint of the scenario (deal, night seed, the night as it happened), set at the count. */
  fingerprint?: string;
  outcome?: Outcome;
  /** AI seats: the seat each would vote for now (their last stated lean). Never shown; cast for an AI seat whose vote turn came too late. */
  aiLean?: (number | null)[];
}

export const VOTE_SECONDS_DEFAULT = 20;
/**
 * The generator for one random moment of a game (a turn's start or end, a live decision, dawn, the random votes). With a
 * play-test night seed, each moment has its own seeded stream, so a replay with identical decisions draws identically.
 */
export const rngFor = (game: Game, label: string): Rng => (game.nightSeed === undefined ? secureRng : seededRng(parseInt(fnv(`${game.nightSeed}:${label}`), 16)));

/** The canonical fingerprint of a scenario: the deal, the night seed, the rules, the night order in force and every night event (shared/fingerprint.ts). */
export const fingerprint = (game: Game): string => scenarioFingerprint(game.state, game.log, nightLength(game) + 1, game.nightSeed);
/** How many entries the night has. Its entry i is logged as turn i + 1, dawn as the turn after the last, the day's events one later. */
export const nightLength = (game: Game) => orderOf(game.state).length;

/** The game's night seats as the engine's runTurn wants them (shared objects, so progress is kept). */
export function nightSeats(game: Game): NightSeat[] {
  game.adoptPlans ??= game.seats.map(() => ({}));
  game.adoptProgress ??= game.seats.map(() => null);
  return game.seats.map((_, i) => ({ plan: game.plans[i], progress: game.progress[i], adoptPlans: game.adoptPlans![i], adoptProgress: game.adoptProgress![i] ?? undefined }));
}
/**
 * Planning is over (its timer, or everyone ready): the whole night resolves at once from everyone's rules, then dawn
 * and the day. Each actor in each entry draws from its own stream, so a replay with the same seed and rules is exact.
 */
export async function endNight(ctx: MutationCtx, room: Doc<"rooms">) {
  const game = room.game as Game;
  const seats = nightSeats(game);
  game.log.push(...resolveNight(game.state, seats, label => rngFor(game, `night:${label}`), game.log));
  seats.forEach((s, i) => { game.adoptProgress![i] = s.adoptProgress ?? null; });
  game.log.push(...dawn(game.state, shapeOf(game.state).deck!, nightLength(game) + 1, rngFor(game, "dawn")));
  const rules = game.state.rules;
  const openFor = rules.openingStatements ? rules.openingSeconds * 1000 : 0;
  if (openFor) {
    game.opening = { until: Date.now() + openFor, done: false, statements: game.seats.map(() => null) };
    await ctx.scheduler.runAt(game.opening.until, internal.timers.openingEnds, { room: room._id, round: room.round });
  }
  game.dayEndsAt = Date.now() + openFor + room.settings.daySeconds * 1000;
  await ctx.scheduler.runAt(game.dayEndsAt, internal.timers.dayEnds, { room: room._id, round: room.round });
  await ctx.db.patch(room._id, { phase: "day", game });
  await syncMedia(ctx, room);
  await onDay(ctx, { ...room, phase: "day", game });
}

/** Is the opening-statement window open (statements held, free chat closed)? */
export const openingOpen = (game: Game) => !!game.opening && !game.opening.done;

/** Reveal the opening statements: one chat message per seat that posted, in seat order, all at once. */
export async function revealOpening(ctx: MutationCtx, room: Doc<"rooms">, game: Game) {
  if (!game.opening || game.opening.done) return;
  for (const st of game.opening.statements) if (st) await ctx.db.insert("messages", { room: room._id, round: room.round, game: room.round, phase: "day", player: st.player, name: st.name, text: st.text, via: st.via });
  game.opening.done = true;
  await ctx.db.patch(room._id, { game });
  await onMessage(ctx, { ...room, game });
}

/** The discussion ends (its timer, the host, or everyone ready): the vote phase begins. */
export async function startVote(ctx: MutationCtx, room: Doc<"rooms">) {
  if (openingOpen(room.game as Game)) await revealOpening(ctx, room, room.game as Game);
  const game = room.game as Game;
  game.voteEndsAt = Date.now() + (room.settings.voteSeconds ?? VOTE_SECONDS_DEFAULT) * 1000;
  await ctx.scheduler.runAt(game.voteEndsAt, internal.timers.voteEnds, { room: room._id, round: room.round });
  await ctx.db.patch(room._id, { phase: "vote", game });
  await syncMedia(ctx, room);
  await onVote(ctx, { ...room, phase: "vote", game });
}

/** Seated humans still in the room: the players the early ends of the discussion and of the vote wait for. */
export const seatedHumans = (game: Game, players: Doc<"players">[]) =>
  game.seats.flatMap((id, i) => (players.some(p => p._id === id && !p.bot) ? [i] : []));

/** The vote phase ends: a seat that has not voted votes for a random other seat; the Moon-Thief's swap happens; count. */
export async function endVote(ctx: MutationCtx, room: Doc<"rooms">) {
  const game = room.game as Game;
  await castLeans(ctx, room, game);
  const n = game.seats.length, voteRng = rngFor(game, "votes");
  game.votes.forEach((v, seat) => {
    if (v !== null) return;
    const others = [...Array(n).keys()].filter(i => i !== seat);
    game.votes[seat] = others[Math.floor(voteRng() * others.length)];
    game.forcedVotes.push(seat);
  });
  const s = game.state, after = nightLength(game) + 2;
  if (game.daySwap) game.log.push({ turn: after, seat: game.daySwap.by, role: s.dealt[game.daySwap.by], step: "day", via: "live", ev: daySwap(s, game.daySwap.a, game.daySwap.b) });
  for (const e of game.seatEffects ?? []) game.log.push({ turn: after, seat: e.by, role: s.dealt[e.by], step: "day", via: "live", ev: { kind: "cut", seat: e.seat, from: e.from, until: e.until } });
  game.fingerprint = fingerprint(game);
  game.outcome = resolveVote(heldRoles(s), game.votes, { forced: game.forcedVotes, bitten: s.bitten, marks: s.marks, held: s.inst, phoenix: s.inst.map(i => isPhoenix(s, i)), rules: s.rules });
  await recordRound(ctx, room, game);
  await ctx.db.patch(room._id, { phase: "ended", game });
  await syncMedia(ctx, room);
  await onEnded(ctx, room);
}

/**
 * The durable record of a resolved round (schema `roundResults`): the room keeps only its current game, so this row is
 * how a finished game can be reconstructed later. Added once, at the count, and never changed or deleted.
 */
export async function recordRound(ctx: MutationCtx, room: Doc<"rooms">, game: Game) {
  const o = game.outcome!, s = game.state, played = heldRoles(s);
  const names = await Promise.all(game.seats.map(async id => (await ctx.db.get(id))?.name ?? "(gone)"));
  await ctx.db.insert("roundResults", {
    room: room._id, code: room.code, round: room.round, at: Date.now(),
    seats: game.seats.map((_, i) => {
      const c = o.counted?.[i];
      return {
        name: names[i], dealt: s.dealt[i], held: s.cards[i], playedAs: played[i], team: o.teams[i],
        vote: game.votes[i], randomVote: game.forcedVotes.includes(i), votesAgainst: o.tally[i] ?? 0,
        eliminated: o.deaths.includes(i), ...(c ? { counted: { as: c.as, text: c.text } } : {}), won: o.winners.includes(i),
      };
    }),
    center: s.center, dealtCenter: s.dealtCenter, eliminated: o.deaths, winningTeam: o.winningTeam, winners: o.winners,
    burned: o.burned, pyreWon: o.pyreWon ?? o.burned, ...(o.hunt ? { hunt: o.hunt } : {}), wolvesDown: o.wolvesDown, centaursDown: o.centaursDown, headline: o.headline, notes: o.notes,
    rules: s.rules, deck: room.settings.deck,
    ...(game.dealSeed !== undefined ? { dealSeed: game.dealSeed } : {}), ...(game.fingerprint ? { fingerprint: game.fingerprint } : {}),
  });
}
