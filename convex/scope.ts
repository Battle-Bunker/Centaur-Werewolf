/** Who is calling, in which room: loaded once and used by both the command dispatcher and the room view. */
import { aiDriver } from "./ai";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import type { CommandContext } from "../shared/commands";
import { HOME_CONTEXT } from "../shared/commands";
import { actingRole, isAuto } from "../shared/engine";
import type { RoleId } from "../shared/roles";
import { ROLE } from "../shared/roles";
import { rulesOf } from "../shared/settings";
import type { Game } from "./game";
import { mediaConfigured } from "./media";

export interface Scope {
  room: Doc<"rooms">;
  /** Everyone in the room, in the order they joined. */
  players: Doc<"players">[];
  me: Doc<"players"> | null;
  /** The caller's seat in the game in progress; -1 when there is none or they are watching. */
  seat: number;
}

/**
 * The game a room's table talk belongs to right now. A game is numbered by its deal (`round`); the lobby already
 * belongs to the game that follows, so the talk starts afresh the moment the table returns to the lobby (play again
 * or abandon), and the result screen keeps the talk of the game just finished until then.
 */
export const talkGame = (room: Pick<Doc<"rooms">, "round" | "phase">) => room.round + (room.phase === "lobby" ? 1 : 0);

export async function loadScope(ctx: QueryCtx, caller: { user: string | null } | { player: Id<"players"> }, code: string | undefined): Promise<Scope | null> {
  if (!code) return null;
  const room = await ctx.db.query("rooms").withIndex("code", q => q.eq("code", code.toUpperCase())).unique();
  if (!room) return null;
  const players = await ctx.db.query("players").withIndex("room", q => q.eq("room", room._id)).collect();
  const me = players.find(p => ("player" in caller ? p._id === caller.player : caller.user !== null && p.user === caller.user)) ?? null;
  const game = room.game as Game | undefined;
  return { room, players, me, seat: me && game ? game.seats.indexOf(me._id) : -1 };
}

/** The ids of an actor's steps that still take a decision. */
export function openSteps(game: Game, seat: number): string[] {
  const p = game.progress[seat];
  if (!p || p.done) return [];
  return (ROLE[game.state.dealt[seat]].steps ?? []).filter((s, i) => i >= p.step && !isAuto(s)).map(s => s.id);
}

/** The role a copier copied and may write rules for: none before the copy, and none for a copy with no night action (another copier, a card that sleeps). */
export function adoptOpen(game: Game, seat: number): RoleId[] {
  const a = game.state.adopted[String(seat)];
  if (!a || game.state.passive?.[String(seat)] || ROLE[a].steps?.some(s => s.effects.some(e => e.kind === "adopt"))) return [];
  return (ROLE[a].steps ?? []).some(s => !isAuto(s)) ? [a] : [];
}

export function contextOf(scope: Scope | null): CommandContext {
  if (!scope) return HOME_CONTEXT;
  const { room, players, me, seat } = scope;
  const game = room.game as Game | undefined;
  return {
    phase: room.phase,
    member: !!me,
    seated: seat >= 0,
    host: !!me && room.host === me._id,
    // The seats the next deal fills: everyone in the room but those sitting out (during a game, everyone).
    players: players.filter(p => !p.sitOut).length,
    center: room.settings.centerCount,
    deck: room.settings.deck,
    openSteps: room.phase === "night" && game && seat >= 0 ? openSteps(game, seat) : [],
    adoptOpen: room.phase === "night" && game && seat >= 0 ? adoptOpen(game, seat) : [],
    voted: !!game && seat >= 0 && game.votes[seat] !== null,
    // Powers of the card the viewer was DEALT, as it is now: a copier has its copy's powers (its own uses of them).
    chatPower: game && seat >= 0 && !game.chatUsed[seat] ? (ROLE[actingRole(game.state, seat)].chat ?? null) : null,
    dayPower: game && seat >= 0 && !game.powerUsed?.[seat] ? (p => (p === "swap" && !game.state.rules.daySwap ? null : p ?? null))(ROLE[actingRole(game.state, seat)].dayPower) : null,
    ready: !!game?.ready?.[seat],
    swapQueued: !!game?.daySwap && game.daySwap.by === seat,
    playtest: !!room.playtest,
    media: mediaConfigured(),
    aiDriver: aiDriver(room),
    aiSeats: players.filter(p => p.ai).length,
    sittingOut: !!me?.sitOut,
    rules: rulesOf(room.settings.rules),
    nightOrder: room.settings.nightOrder?.length ? room.settings.nightOrder : null,
    mustDeal: room.settings.mustDeal ?? null,
  };
}
