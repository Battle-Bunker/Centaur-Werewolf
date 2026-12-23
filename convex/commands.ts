/**
 * The one way in for every change: `run` takes a command id from the registry (shared/commands.ts), checks it is
 * available to this caller now, validates its arguments against the registry's schema, and calls its handler.
 * The palette, the buttons and the MCP server all call this mutation and nothing else. It is also where sign-in is
 * enforced: a call from the app is refused unless a person is signed in (convex/identity.ts), and a seat is found by
 * that person's user id, never by anything the browser claims. It also enforces the presence gate
 * (convex/presence.ts): while a seat effect silences a player, their calls are refused exactly as an unreachable
 * server would refuse them.
 */
import { ConvexError, v } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { because, internalMutation, mutation } from "./recorded";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { availability, COMMAND, isAccountCommand, type CommandId } from "../shared/commands";
import { advance, deckProblem, dealFixed, freshProgress, orderOf, secureRng, seededRng, shapeOf, shuffle, shuffleDeck, validPlan, type StepPlan } from "../shared/engine";
import { isCopy, NIGHT_ACTION } from "../shared/nightActions";
import { withRequired } from "../shared/mustDeal";
import { defaultOrder, entryAction, moveInOrder, nightOrderProblem, nightSchedule, orderIssues, sameOrder, stepTurns, unpackInOrder } from "../shared/nightOrder";
import { defaultSettings } from "../shared/presets";
import { aRole, ROLE, type RoleId } from "../shared/roles";
import { rulesOf } from "../shared/settings";
import { seatName } from "../shared/text";
import { endNight, endVote, openingOpen, revealOpening, rngFor, seatedHumans, startVote, VOTE_SECONDS_DEFAULT, type Game } from "./game";
import { gateOf, LATE_SEND_MS, UNREACHABLE } from "./presence";
import { contextOf, loadScope, talkGame, type Scope } from "./scope";
import { accountName, isAccountNameOf, SIGNED_OUT, userOf, type User } from "./identity";
import { answerRequest, createKey, secret, sha256 } from "./mcpAuth";
import * as grants from "./grants";
import { onMessage, onNight } from "./ai";
import { aiName } from "../shared/ai";
import { issueToken, saveReport, syncMedia } from "./media";
import * as presets from "./presets";
import { clearTokens, placeToken, tokenKey, tokenPlace, tokenProblem } from "../shared/suspicions";

/** A player's suspicion tokens for the room's current game, if they have placed any. */
const suspicionRow = (ctx: MutationCtx, room: Doc<"rooms">, player: Id<"players">) =>
  ctx.db.query("suspicions").withIndex("player", q => q.eq("room", room._id).eq("round", room.round).eq("player", player)).unique();
const OPENING_WAIT = "Opening statements are under way: sealed messages open once they are revealed.";

/** Commands that change something. Reads (room.view, room.wait, rules.read) are answered by convex/agent.ts. */
type ServerId = Exclude<CommandId, `ui.${string}` | "room.view" | "room.wait" | "rules.read">;
// biome-ignore lint: handlers receive arguments already validated by the registry's schema.
type Handler = (ctx: MutationCtx, scope: Scope | null, args: any, user: User | null, via: Via) => Promise<unknown>;
/** How a command was sent: by the person at the app, by an assistant over MCP, or by an AI player (convex/ai.ts). */
type Via = "app" | "agent" | "ai";

const fail = (message: string): never => { throw new ConvexError(message); };
/** After a lobby change to the deck, the centre or who is seated: what still stops game_start (null: ready to deal). */
async function startCheck(ctx: MutationCtx, roomId: Id<"rooms">) {
  const room = (await ctx.db.get(roomId))!;
  const players = await ctx.db.query("players").withIndex("room", q => q.eq("room", roomId)).collect();
  return { deckProblem: deckProblem(room.settings.deck as RoleId[], players.filter(p => !p.sitOut).length, room.settings.centerCount, rulesOf(room.settings.rules), room.settings.mustDeal) };
}
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const BOT_NAMES = ["Ash", "Briar", "Cinder", "Dusk", "Ember", "Fern", "Gale", "Hazel", "Ivy", "Juniper", "Kestrel", "Lark"];

/** Seats a person at a table, under their account's name (convex/identity.ts `accountName`). Already seated: nothing changes. */
async function seat(ctx: MutationCtx, code: string, user: User) {
  const room = await ctx.db.query("rooms").withIndex("code", q => q.eq("code", code)).unique();
  if (!room) return fail(`There is no room ${code}.`);
  const existing = await ctx.db.query("players").withIndex("user", q => q.eq("user", user.id).eq("room", room._id)).unique();
  if (!existing) {
    const others = await ctx.db.query("players").withIndex("room", q => q.eq("room", room._id)).collect();
    if (others.length >= 12) fail("That table is full (12 seats).");
    await ctx.db.insert("players", { room: room._id, user: user.id, name: accountName(user, others.map(p => p.name)), image: user.image, bot: false });
  }
  return { code };
}

/**
 * An authenticated message: the seal of `seal` (a role id). A real one and a forged one are the same artefact (same
 * text format, same seal); only the hidden `forged` flag differs, revealed after the game.
 */
async function sealedPost(ctx: MutationCtx, s: Scope, text: string, seal: string, forged: boolean, via: Via) {
  const game = s.room.game as Game;
  game.chatUsed[s.seat] = true;
  await ctx.db.patch(s.room._id, { game });
  await ctx.db.insert("messages", { room: s.room._id, round: s.room.round, game: talkGame(s.room), phase: s.room.phase, player: s.me!._id, name: s.me!.name, text, via, seal, ...(forged ? { forged } : {}) });
  await onMessage(ctx, { ...s.room, game });
}
/** The wording of a Notary's sealed report, shared by the real report and its forgery: a pair, never one card. */
const reportText = (seats: number[], card: string, names: { players: { name: string }[] }) => {
  const [a, b] = [...seats].sort((x, y) => x - y);
  return `Sealed report: at night, at least one of ${seatName(a, names)}'s and ${seatName(b, names)}'s cards was ${aRole(card)}.`;
};
async function seatNames(ctx: MutationCtx, game: Game) {
  return { players: await Promise.all(game.seats.map(async id => ({ name: (await ctx.db.get(id))?.name ?? "(left)" }))) };
}

const HANDLERS: Record<ServerId, Handler> = {
  "room.create": async (ctx, _s, a, user) => {
    let code = "";
    do code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join("");
    while (await ctx.db.query("rooms").withIndex("code", q => q.eq("code", code)).unique());
    const room = await ctx.db.insert("rooms", { code, phase: "lobby", round: 0, playtest: a.playtest ?? false, settings: { ...(defaultSettings() as Doc<"rooms">["settings"]), voteSeconds: VOTE_SECONDS_DEFAULT, rules: {} } });
    const host = await ctx.db.insert("players", { room, user: user!.id, name: accountName(user!, []), image: user!.image, bot: false });
    await ctx.db.patch(room, { host });
    return { code };
  },
  "room.join": (ctx, _s, a, user) => seat(ctx, a.code.toUpperCase(), user!),
  "room.leave": async (ctx, s) => {
    const { room, players, me } = s!;
    await ctx.db.delete(me!._id);
    const humans = players.filter(p => !p.bot && !p.ai && p._id !== me!._id);
    if (!humans.length) {
      for (const p of players) if (p._id !== me!._id) await ctx.db.delete(p._id);
      await ctx.db.delete(room._id);
    } else if (room.host === me!._id) await ctx.db.patch(room._id, { host: humans[0]._id });
    await syncMedia(ctx, room);
  },
  "room.addBot": async (ctx, s) => {
    const taken = new Set(s!.players.map(p => p.name));
    const name = BOT_NAMES.find(n => !taken.has(n)) ?? `Bot ${s!.players.length}`;
    await ctx.db.insert("players", { room: s!.room._id, name, bot: true });
    return startCheck(ctx, s!.room._id);
  },
  "room.addAI": async (ctx, s) => {
    await ctx.db.insert("players", { room: s!.room._id, name: aiName(s!.players.map(p => p.name)), bot: false, ai: { addedBy: s!.me!._id } });
  },
  "room.setAITier": async (ctx, s, a) => {
    await ctx.db.patch(s!.room._id, { ai: { ...(s!.room.ai ?? { driver: "server" }), tier: a.tier } });
  },
  "ai.connectRunner": async (ctx, s) => {
    const key = secret("cwr");
    await ctx.db.patch(s!.room._id, { ai: { tier: s!.room.ai?.tier ?? "strong", driver: "external", runnerKeyHash: await sha256(key) } });
    return { key };
  },
  "room.sitOut": async (ctx, s, a) => {
    await ctx.db.patch(s!.me!._id, { sitOut: a.out || undefined });
    return s!.room.phase === "lobby" ? startCheck(ctx, s!.room._id) : undefined;
  },
  "room.remove": async (ctx, s, a) => {
    const byName = s!.players.filter(p => p.name.toLowerCase() === String(a.player).trim().toLowerCase());
    const target = s!.players.find(p => p._id === a.player) ?? (byName.length === 1 ? byName[0] : undefined);
    if (!target) return fail("That player is not in this room.");
    if (target._id === s!.me!._id) return fail("To go yourself, leave the room.");
    await ctx.db.delete(target._id);
    await syncMedia(ctx, s!.room);
    return s!.room.phase === "lobby" ? startCheck(ctx, s!.room._id) : undefined;
  },
  "setup.addRole": async (ctx, s, a) => {
    const { room } = s!;
    await ctx.db.patch(room._id, { settings: { ...room.settings, deck: [...room.settings.deck, a.role] } });
    return startCheck(ctx, room._id);
  },
  "setup.removeRole": async (ctx, s, a) => {
    const { room } = s!;
    const deck = [...room.settings.deck];
    deck.splice(deck.lastIndexOf(a.role), 1);
    await ctx.db.patch(room._id, { settings: { ...room.settings, deck } });
    return startCheck(ctx, room._id);
  },
  // One way to start from a recommended setup: this is the built-in preset for the table's size, loaded as any preset is.
  "setup.useRecommended": (ctx, s) => presets.loadRecommended(ctx, s!),
  "preset.list": (ctx, s) => presets.listFor(ctx, s!),
  "preset.export": (ctx, s, a) => presets.exportPreset(ctx, s!, a.preset),
  "preset.load": (ctx, s, a) => presets.load(ctx, s!, a),
  "preset.save": (ctx, s, a) => presets.save(ctx, s!, a),
  "preset.rename": (ctx, s, a) => presets.rename(ctx, s!, a),
  "preset.duplicate": (ctx, s, a) => presets.duplicate(ctx, s!, a),
  "preset.delete": (ctx, s, a) => presets.remove(ctx, s!, a),
  "preset.import": (ctx, s, a) => presets.importText(ctx, s!, a),
  "setup.setTimer": async (ctx, s, a) => {
    const key = ({ dusk: "duskSeconds", day: "daySeconds", vote: "voteSeconds" } as const)[a.timer as "dusk" | "day" | "vote"];
    await ctx.db.patch(s!.room._id, { settings: { ...s!.room.settings, [key]: a.seconds } });
  },
  "setup.setCenter": async (ctx, s, a) => {
    await ctx.db.patch(s!.room._id, { settings: { ...s!.room.settings, centerCount: a.count } });
    return startCheck(ctx, s!.room._id);
  },
  "setup.setRule": async (ctx, s, a) => {
    const { room } = s!;
    await ctx.db.patch(room._id, { settings: { ...room.settings, rules: { ...rulesOf(room.settings.rules), [a.rule]: a.value } } });
  },
  "setup.setMustDeal": async (ctx, s, a) => {
    const { mustDeal: before, ...settings } = s!.room.settings;
    const mustDeal = withRequired(before, a.team, a.roles);
    await ctx.db.patch(s!.room._id, { settings: mustDeal ? { ...settings, mustDeal } : settings });
    return startCheck(ctx, s!.room._id);
  },
  "setup.setNightOrder": (ctx, s, a) => saveNightOrder(ctx, s!, a.order),
  "setup.moveNightAction": (ctx, s, a) => saveNightOrder(ctx, s!, moveInOrder(nightSchedule(s!.room.settings.deck, s!.room.settings.nightOrder), a.action, a.position)),
  "setup.unpackNightAction": (ctx, s, a) => saveNightOrder(ctx, s!, unpackInOrder(s!.room.settings.deck, nightSchedule(s!.room.settings.deck, s!.room.settings.nightOrder), a.action, a.unpack)),
  "setup.resetNightOrder": async (ctx, s) => {
    const { nightOrder: _gone, ...settings } = s!.room.settings;
    await ctx.db.patch(s!.room._id, { settings });
  },
  "setup.fixDeal": async (ctx, s, a) => {
    const { room, players } = s!;
    const problem = fixedDealProblem({ seats: a.seats, cards: a.cards }, players.filter(p => !p.sitOut).map(p => p._id), room.settings.deck);
    if (problem) return fail(problem);
    await ctx.db.patch(room._id, { settings: { ...room.settings, fixedDeal: { seed: a.seed, seats: a.seats, cards: a.cards, nightSeed: a.nightSeed } } });
  },
  "setup.clearDeal": async (ctx, s) => {
    const { fixedDeal: _gone, ...settings } = s!.room.settings;
    await ctx.db.patch(s!.room._id, { settings });
  },
  "chat.send": async (ctx, s, a, _user, via) => {
    const { room, me } = s!;
    const og = room.game as Game | undefined;
    if (room.phase === "day" && og && openingOpen(og)) {
      const seat = s!.seat;
      if (seat < 0) return fail("Opening statements are under way: only seated players post one, and free chat opens after the reveal.");
      if (og.opening!.statements[seat]) return fail("Your opening statement is in. It will be revealed with everyone's (in seat order) when all are in or the opening window ends; free chat opens then.");
      og.opening!.statements[seat] = { text: a.text, name: me!.name, player: me!._id, via };
      if (seatedHumans(og, s!.players).every(i => og.opening!.statements[i])) return revealOpening(ctx, room, og);
      await ctx.db.patch(room._id, { game: og });
      return;
    }
    await ctx.db.insert("messages", { room: room._id, round: room.round, game: talkGame(room), phase: room.phase, player: me!._id, name: me!.name, text: a.text, via });
    await onMessage(ctx, room);
  },
  "chat.sendSigned": (ctx, s, a, _t, via) => (openingOpen(s!.room.game as Game) ? fail(OPENING_WAIT) : sealedPost(ctx, s!, a.text, "signet", false, via)),
  "chat.sendReport": async (ctx, s, a, _t, via) => {
    if (openingOpen(s!.room.game as Game)) return fail(OPENING_WAIT);
    const game = s!.room.game as Game;
    const look = game.log.find(e => e.seat === s!.seat && e.ev.kind === "look" && e.ev.roles && e.ev.slots.length === 2 && e.ev.slots.every(x => x.k === "p"));
    if (!look || look.ev.kind !== "look" || !look.ev.roles) return fail("You have no night look at two players to report.");
    const seen = look.ev.roles;
    const card = a.card ?? seen[Math.floor(Math.random() * seen.length)];
    if (!seen.includes(card)) return fail(`You saw ${seen.map(r => ROLE[r]?.name ?? r).join(" and ")}: the report names one of those.`);
    await sealedPost(ctx, s!, reportText(look.ev.slots.map(x => x.i), card, await seatNames(ctx, game)), "notary", false, via);
  },
  "chat.forgeSeal": async (ctx, s, a, _t, via) => {
    if (openingOpen(s!.room.game as Game)) return fail(OPENING_WAIT);
    const game = s!.room.game as Game;
    if (a.as === "notary" && (a.seat >= game.seats.length || a.seat2 >= game.seats.length)) return fail("There is no such seat.");
    const text = a.as === "signet" ? a.text : reportText([a.seat, a.seat2], a.card, await seatNames(ctx, game));
    await sealedPost(ctx, s!, text, a.as, true, via);
  },
  "connect.createKey": async (ctx, _s, a, user) => {
    const { key, id } = await createKey(ctx, user!, a.scopes, a.label);
    return { key, connection: id };
  },
  "connect.revoke": (ctx, _s, a, user) => grants.revokeConnection(ctx, user!, a.connection),
  "connect.approve": async (ctx, _s, a, user) => {
    const err = await answerRequest(ctx, a.request, a.completion, { user: user!, scopes: a.scopes });
    if (err) return fail(err);
  },
  "connect.deny": async (ctx, _s, a) => {
    const err = await answerRequest(ctx, a.request, a.completion, null);
    if (err) return fail(err);
  },
  "grant.approve": (ctx, s, a, user) => grants.approve(ctx, s!, user!, a),
  "grant.give": (ctx, s, a, user) => grants.give(ctx, s!, user!, a),
  "grant.deny": (ctx, _s, a, user) => grants.deny(ctx, user!, a.request),
  "grant.revoke": (ctx, _s, a, user) => grants.revoke(ctx, user!, a.grant),
  "game.start": async (ctx, s) => {
    const { room, players } = s!;
    const { deck, duskSeconds } = room.settings;
    const rules = rulesOf(room.settings.rules);
    // Seating and the shuffle draw from separate generators: the platform's cryptographic one, or two streams of the
    // play-test seed, so neither can echo the other (see sim/deal-uniformity.ts).
    const fixed = room.playtest ? room.settings.fixedDeal : undefined;
    const problem = fixed && fixedDealProblem(fixed, players.filter(p => !p.sitOut).map(p => p._id), deck);
    if (problem) return fail(`The fixed deal no longer fits the table: ${problem} Clear it or fix it again.`);
    // Every game has a seed (recorded, shown after the game): the fixed one, or one drawn from the secure generator.
    const dealSeed = fixed?.seed ?? Math.floor(secureRng() * 2 ** 31);
    const seatRng = seededRng(dealSeed), cardRng = seededRng(dealSeed ^ 0x5bd1e995);
    // Everyone in the room takes a seat, except members sitting out (a host watching a table of AI players).
    const seated = players.filter(p => !p.sitOut);
    const seats = fixed?.seats ?? shuffle(seated, seatRng).map(p => p._id);
    // The night order in force is fixed at the deal: the table's own order where it has one, else the default.
    const order = nightSchedule(deck, room.settings.nightOrder);
    // Which card is which copy of a stack is a draw of its own: it follows neither the seating nor the shuffle.
    // A play-test night seed fixes it too, so a scenario replays exactly.
    const nightSeed = fixed?.nightSeed !== undefined || fixed?.seed !== undefined ? fixed.nightSeed ?? (fixed.seed! ^ 0x2545f491) >>> 0 : undefined;
    const state = dealFixed(fixed?.cards ?? shuffleDeck(deck, seats.length, cardRng, room.settings.mustDeal), seats.length, rules, order, seededRng(((nightSeed ?? dealSeed) ^ 0x3c6ef372) >>> 0));
    const now = Date.now();
    const game: Game = {
      seats, state, planStartsAt: now, planEndsAt: now + duskSeconds * 1000, planReady: seats.map(() => false), log: [],
      plans: seats.map(() => ({})), adoptPlans: seats.map(() => ({})), adoptProgress: seats.map(() => null),
      progress: state.dealt.map(r => ({ ...freshProgress(), done: !ROLE[r].steps })),
      votes: seats.map(() => null), forcedVotes: [], chatUsed: seats.map(() => false), powerUsed: seats.map(() => false), ready: seats.map(() => false), seatEffects: [],
      daySwap: null, fixed: !!fixed, dealSeed, ...(nightSeed !== undefined ? { nightSeed } : {}),
    };
    const round = room.round + 1;
    await ctx.db.patch(room._id, { phase: "night", round, game });
    await ctx.scheduler.runAt(game.planEndsAt, internal.timers.nightEnds, { room: room._id, round });
    await syncMedia(ctx, room);
    await onNight(ctx, { ...room, phase: "night", round, game });
  },
  "night.planStep": async (ctx, s, a) => {
    const { room, seat } = s!;
    const game = room.game as Game;
    const role = ROLE[a.as ?? game.state.dealt[seat]];
    const err = validPlan(role, a.step, seat, shapeOf(game.state), a.plan as StepPlan);
    if (err) return fail(err);
    if (a.as) (game.adoptPlans![seat][a.as] ??= {})[a.step] = a.plan;
    else {
      game.plans[seat][a.step] = a.plan;
      // The copy phase coincides with planning: a copier's own copy is made the moment its rule is set, against the
      // table as dealt, so that the player can then write the rules of the card they copied. Everything else waits.
      const action = stepTurns(role.id)[(role.steps ?? []).findIndex(st => st.id === a.step)];
      if (action && isCopy(NIGHT_ACTION[action])) {
        const order = orderOf(game.state), at = order.findIndex(e => entryAction(e) === action);
        game.log.push(...advance(game.state, seat, game.plans[seat], game.progress[seat], at + 1, rngFor(game, `night:copy:${seat}`), { live: a.step, history: game.log, action, at }));
      }
    }
    await ctx.db.patch(room._id, { game });
  },
  "night.clearStep": async (ctx, s, a) => {
    const game = s!.room.game as Game;
    if (a.as) delete game.adoptPlans?.[s!.seat]?.[a.as]?.[a.step];
    else delete game.plans[s!.seat][a.step];
    await ctx.db.patch(s!.room._id, { game });
  },
  "night.ready": async (ctx, s, a) => {
    const { room, players, seat } = s!;
    const game = room.game as Game;
    (game.planReady ??= game.seats.map(() => false))[seat] = a.ready;
    if (seatedHumans(game, players).every(i => game.planReady[i])) await endNight(ctx, { ...room, game });
    else await ctx.db.patch(room._id, { game });
  },
  "day.vote": async (ctx, s, a) => {
    const { room, players, seat } = s!;
    const game = room.game as Game;
    if (a.seat >= game.seats.length) return fail("There is no such seat.");
    if (a.seat === seat) return fail("You cannot vote for yourself.");
    game.votes[seat] = a.seat;
    if (seatedHumans(game, players).some(i => game.votes[i] === null)) await ctx.db.patch(room._id, { game });
    else await endVote(ctx, { ...room, game });
  },
  "day.clearVote": async (ctx, s) => {
    const game = s!.room.game as Game;
    game.votes[s!.seat] = null;
    await ctx.db.patch(s!.room._id, { game });
  },
  "day.queueSwap": async (ctx, s, a) => {
    const { room, seat } = s!;
    const game = room.game as Game;
    if (a.a >= game.seats.length || a.b >= game.seats.length) return fail("There is no such seat.");
    if (a.a === seat || a.b === seat) return fail("Your own card cannot be part of the swap: choose two other players.");
    if (a.a === a.b) return fail("Choose two different players.");
    game.daySwap = { a: a.a, b: a.b, by: seat };
    await ctx.db.patch(room._id, { game });
  },
  "day.clearSwap": async (ctx, s) => {
    const game = s!.room.game as Game;
    game.daySwap = null;
    await ctx.db.patch(s!.room._id, { game });
  },
  "day.ready": async (ctx, s, a) => {
    const { room, players, seat } = s!;
    const game = room.game as Game;
    if (openingOpen(game)) return fail("Opening statements are under way: you can get ready once they are revealed.");
    (game.ready ??= game.seats.map(() => false))[seat] = a.ready;
    if (seatedHumans(game, players).every(i => game.ready[i])) await startVote(ctx, { ...room, game });
    else await ctx.db.patch(room._id, { game });
  },
  "day.cutLine": async (ctx, s, a) => {
    const { room, seat } = s!;
    const game = room.game as Game;
    if (a.seat >= game.seats.length) return fail("There is no such seat.");
    if (a.seat === seat) return fail("Choose another player.");
    if (game.powerUsed?.[seat]) return fail("You have already used it.");
    (game.powerUsed ??= game.seats.map(() => false))[seat] = true;
    const now = Date.now();
    (game.seatEffects ??= []).push({ seat: a.seat, kind: "blackout", from: now, until: now + rulesOf(room.settings.rules).cutSeconds * 1000, by: seat, source: "hush" });
    await ctx.db.patch(room._id, { game });
    // Video and audio obey the cut: the seat is put out of the call now, and kept out while the cut lasts.
    await syncMedia(ctx, room, { sweep: true });
  },
  "notes.token": async (ctx, s, a) => {
    const { room, me } = s!;
    const game = room.game as Game;
    const at = tokenPlace(a, { players: game.seats.length, center: game.state.center.length });
    if (typeof at === "string") return fail(at);
    const problem = tokenProblem(a.token, room.settings.deck as RoleId[]);
    if (problem) return fail(problem);
    const row = await suspicionRow(ctx, room, me!._id);
    const tokens = placeToken(row?.tokens ?? {}, at, a.token, a.on ?? true);
    if (row) await ctx.db.patch(row._id, { tokens });
    else await ctx.db.insert("suspicions", { room: room._id, round: room.round, player: me!._id, tokens });
    return { tokens: tokens[tokenKey(at)] ?? [] };
  },
  "notes.clearTokens": async (ctx, s, a) => {
    const { room, me } = s!;
    const game = room.game as Game;
    const at = a.seat === undefined && a.center === undefined ? undefined : tokenPlace(a, { players: game.seats.length, center: game.state.center.length });
    if (typeof at === "string") return fail(at);
    const row = await suspicionRow(ctx, room, me!._id);
    if (row) await ctx.db.patch(row._id, { tokens: clearTokens(row.tokens, at) });
  },
  "day.endDiscussion": (ctx, s) => startVote(ctx, s!.room),
  // Answers with the server's clock: the page sets its send stamps by it (src/app/store.tsx, `dispatch`'s `sentAt`).
  "presence.heartbeat": async (ctx, s) => { const now = Date.now(); await ctx.db.patch(s!.me!._id, { lastSeenAt: now }); return { now }; },
  "game.abandon": async (ctx, s) => { await ctx.db.patch(s!.room._id, { phase: "lobby", game: undefined }); await syncMedia(ctx, s!.room); },
  "game.playAgain": async (ctx, s) => { await ctx.db.patch(s!.room._id, { phase: "lobby", game: undefined }); await syncMedia(ctx, s!.room); },
  "media.join": (ctx, s, _a, _t, via) => issueToken(ctx, s!, via),
  "media.report": (ctx, s, a, _t, via) => saveReport(ctx, s!, a.report, via),
};

/**
 * Stores a table's own night order: the order in force for the current deck (unknown ids dropped, missing actions in
 * their default places), or nothing when that is the default order. Answers with the order and what it costs.
 */
async function saveNightOrder(ctx: MutationCtx, s: Scope, wanted: string[]) {
  const { room } = s;
  const deck = room.settings.deck;
  const problem = nightOrderProblem(deck, wanted);
  if (problem) return fail(problem);
  const order = nightSchedule(deck, wanted), isDefault = sameOrder(order, defaultOrder(deck));
  const { nightOrder: _old, ...rest } = room.settings;
  await ctx.db.patch(room._id, { settings: isDefault ? rest : { ...rest, nightOrder: order } });
  return { order, isDefault, ignored: wanted.filter(id => !order.includes(id)), warnings: orderIssues(deck, order).map(i => i.text) };
}

/** Why a fixed seating or deal does not fit the room's players and deck, or null. */
function fixedDealProblem(f: { seats?: string[]; cards?: string[] }, players: string[], deck: string[]): string | null {
  if (f.seats && (f.seats.length !== players.length || new Set(f.seats).size !== f.seats.length || f.seats.some(id => !players.includes(id)))) return "The seating must list every player in the room exactly once.";
  if (f.cards && [...f.cards].sort().join() !== [...deck].sort().join()) return "The fixed cards must be exactly the cards of the deck, rearranged.";
  return null;
}

/**
 * Who is calling: the app, for the person signed in there (null: nobody is); an assistant acting for a person's
 * account (`agent`, convex/mcp.ts: account commands only, under the account permissions of its connection); or an
 * assistant at a table, acting as the seat its grant names (convex/grants.ts), or an AI player (convex/ai.ts).
 */
export type Caller = { user: User | null; agent?: boolean } | { player: Id<"players">; ai?: boolean };

/** The single path every command takes, whoever sends it. */
export async function dispatch(ctx: MutationCtx, caller: Caller, code: string | undefined, id: string, args: unknown, sentAt?: number) {
  const cmd = COMMAND[id];
  const handler = HANDLERS[id as ServerId];
  if (!cmd || cmd.runs !== "server" || !handler) return fail(`Unknown command ${id}.`);
  const seatAgent = "player" in caller, accountAgent = !seatAgent && !!caller.agent;
  // The sign-in gate: nothing is created, joined, said or done from the app without a signed-in person.
  if (!seatAgent && !caller.user) return fail(SIGNED_OUT);
  const parsed = cmd.params.safeParse(args ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return fail(issue ? `${issue.path.join(".") || "arguments"}: ${issue.message}` : "Those arguments are not valid.");
  }
  // Account commands (creating and joining a table, connecting assistants) are done outside any room, whatever page
  // the caller is looking at. An assistant acting for an account reaches nothing else; one acting as a seat reaches
  // nothing outside its room.
  const outside = isAccountCommand(cmd);
  if (outside && seatAgent) return fail("An assistant acts inside the room it was granted.");
  if (!outside && accountAgent) return fail("A room needs a grant.");
  const scope = outside ? null : await loadScope(ctx, seatAgent ? caller : { user: caller.user!.id }, code);
  if (!scope && !outside) return fail("That room no longer exists.");
  // The presence gate, before anything else is decided or revealed: a silenced player's calls fail as an unreachable
  // server's would. A blackout refuses every call; a lighter effect would refuse only what others can perceive.
  // A call the page stamped (`sentAt`, the server's clock as the page knows it) is judged at the moment it was sent as
  // well as now: a link that held it can deliver it after the window, and what was sent while unreachable must never
  // arrive later (CR-20). One older than LATE_SEND_MS is refused outright: the page has said "Not sent" by then.
  const now = Date.now();
  if (sentAt !== undefined && now - sentAt > LATE_SEND_MS) return fail(UNREACHABLE);
  if (scope?.me) {
    const gate = (at: number) => gateOf(scope.room.game as Game | undefined, scope.room.phase, rulesOf(scope.room.settings.rules), scope.seat, at);
    for (const at of sentAt !== undefined && sentAt < now ? [now, sentAt] : [now]) {
      const g = gate(at);
      if (!g.open && (g.kind === "blackout" || cmd.perceivable)) return fail(UNREACHABLE);
    }
  }
  // A seat's name is the account's, not the player's to set. One that is something else (chosen or shortened under
  // earlier versions, or the account's name has changed since) is brought back to it, between games only, so a name
  // never changes under a game in progress. A development user's name is whatever its script gave when it sat down.
  if (!seatAgent && !accountAgent && scope?.me && (scope.room.phase === "lobby" || scope.room.phase === "ended") && !caller.user!.id.startsWith("dev:") && !isAccountNameOf(caller.user!, scope.me.name)) {
    const name = accountName(caller.user!, scope.players.filter(p => p._id !== scope.me!._id).map(p => p.name));
    await ctx.db.patch(scope.me._id, { name });
    scope.me.name = name;
  }
  const can = availability(cmd, contextOf(scope), parsed.data as Record<string, unknown>);
  if (!can.ok) return fail(can.reason);
  const via: Via = seatAgent ? (caller.ai ? "ai" : "agent") : accountAgent ? "agent" : "app";
  const act = { id, via, args: parsed.data, ...(scope && scope.seat >= 0 ? { seat: scope.seat } : {}), ...(scope?.me ? { player: scope.me._id } : {}) };
  return (await because(ctx, act, () => handler(ctx, scope, parsed.data, seatAgent ? null : caller.user, via))) ?? null;
}

/** The app's way in: the palette and every button call this. */
export const run = mutation({
  // `token` is the development bypass's identity (convex/identity.ts); without the bypass it is ignored.
  // `devName` names a development user (the harness's seats); like `token` it is ignored without the bypass.
  // `sentAt`: when the page sent it, on the server's clock as the page knows it (from the heartbeat); see `dispatch`.
  args: { id: v.string(), token: v.optional(v.string()), devName: v.optional(v.string()), code: v.optional(v.string()), args: v.optional(v.any()), sentAt: v.optional(v.number()) },
  handler: async (ctx, { id, token, devName, code, args, sentAt }) => dispatch(ctx, { user: await userOf(ctx, token, devName) }, code, id, args, sentAt),
});

/** An assistant at a table: convex/mcp.ts has checked its grant, and calls this as the seat the grant names. */
export const runAs = internalMutation({
  args: { player: v.id("players"), code: v.string(), id: v.string(), args: v.optional(v.any()) },
  handler: (ctx, { player, code, id, args }) => dispatch(ctx, { player }, code, id, args),
});

/** An assistant acting for an account: convex/mcp.ts has checked the connection's account permission for the command. */
export const runForAccount = internalMutation({
  args: { user: v.string(), name: v.optional(v.string()), image: v.optional(v.string()), id: v.string(), args: v.optional(v.any()) },
  handler: (ctx, { user, name, image, id, args }) => dispatch(ctx, { user: { id: user, name, image }, agent: true }, undefined, id, args),
});
