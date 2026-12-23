/**
 * What an assistant reads. The same secrecy as the app's view (convex/rooms.ts): it is built from the same scope and
 * shows one player only what that player may see, but as labelled data a model can act on without the screen, with the
 * legal choices for each open step spelled out. Every top-level key is always present; a key that does not apply in
 * this phase is null. Times are computed against `now`, passed in by the HTTP action (a query's own clock would be
 * cached), and given both as absolute end times and as seconds left.
 */
import { rosterOf } from "../shared/roster";
import { tokenName, tokenSlot } from "../shared/suspicions";
import { v } from "convex/values";
import { internalQuery, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { actingRole, copierOptions, deckProblem, freshProgress, isAuto, isPhoenix, legalTargets, orderOf, publicMarks, seededRng, shapeOf, shuffle, targetVars, visibleRevealed, visibleShown, type Progress, type StepPlan } from "../shared/engine";
import { actionName } from "../shared/nightActions";
import { describeRequired } from "../shared/mustDeal";
import { describeOrder, entryAction, inTurnOf } from "../shared/nightOrder";
import { nightTimeline } from "../shared/timeline";
import { varsFor } from "../shared/nightVars";
import { aRole, condSource, legalRoles, pickCount, ROLE, ROLES, TEAM_NAME, type RoleId, type Slot } from "../shared/roles";
import { canonical, snapshotConfig } from "../shared/presets";
import { loadedFrom } from "./presets";
import { describeRules, noiseWarning, rulesOf, type Rules } from "../shared/settings";
import { cardOf, describe, revealHidden, seatName, voteLine, type Names } from "../shared/text";
import { nightLength, seatedHumans, type Game } from "./game";
import { liveness, ONLINE_TIMEOUT_MS } from "./presence";
import { redact, sealNote } from "./rooms";
import { loadScope, talkGame, type Scope } from "./scope";

const secs = (ms: number) => Math.max(0, Math.round(ms / 1000));
/** The label every text uses for a slot ("centre card 1" for { k: "c", i: 0 }), shown beside every slot argument. */
const slotLabelOf = (s: Slot) => (s.k === "c" ? `centre card ${s.i + 1}` : `seat ${s.i}`);
/**
 * A deck as a player may see it listed: in roster order. Never in the order the engine holds it during a game
 * (`shapeOf(state).deck` is the deal: seat 0's card first, the centre last), which would tell every card's place.
 */
const publicDeck = (deck: RoleId[]): RoleId[] => { const at = new Map(ROLES.map((r, i) => [r.id, i])); return [...deck].sort((a, b) => (at.get(a) ?? 0) - (at.get(b) ?? 0)); };
const roleCard = (id: RoleId) => ({ id, name: ROLE[id].name, team: TEAM_NAME[ROLE[id].team], rule: ROLE[id].rules });

// ───────────── chat ─────────────

/** The current game's table talk only (convex/scope.ts `talkGame`): `n` and `chatCount` start again with each game. */
async function chatRows(ctx: QueryCtx, scope: Scope) {
  return ctx.db.query("messages").withIndex("game", q => q.eq("room", scope.room._id).eq("game", talkGame(scope.room))).collect();
}
function chat(scope: Scope, rows: Awaited<ReturnType<typeof chatRows>>, since: number) {
  const ended = scope.room.phase === "ended";
  const game = scope.room.game as Game | undefined;
  return rows.flatMap((m, n) => {
    if (n < since) return [];
    const seal = m.seal ?? (m.mark === "signed" ? "signet" : null);
    // Unsigned and sealed messages carry no name or seat until the game ends (a seal names a role, never a player).
    const hidden = (m.mark === "unsigned" || !!seal) && !(ended && m.round === scope.room.round);
    const seat = hidden || !game ? null : (i => (i >= 0 ? i : null))(game.seats.indexOf(m.player));
    return [{
      n,
      from: hidden ? (seal ? `sealed: the ${ROLE[seal]?.name ?? seal}` : "(unsigned)") : seat === null ? m.name : `${m.name} (seat ${seat})`,
      seat,
      ...(hidden && seal && m.player === scope.me?._id ? { yours: true } : {}),
      phase: m.phase,
      text: m.text,
      ...(seal ? { sealed: sealNote(seal) } : {}),
      ...(ended && m.forged ? { FORGED: "This seal was forged by a Counterfeiter." } : {}),
      ...(m.mark === "unsigned" ? { unsigned: "Sent anonymously: the sender's name is withheld until the game ends." } : {}),
    }];
  });
}

// ───────────── versions ─────────────

/**
 * The version is a list of named parts, so room_wait can wait for one kind of change (shared/commands.ts
 * `versionKey`). It does not include the clock or other players' night turns: only what this viewer can see change.
 */
function versionParts(scope: Scope, chatCount: number): Record<string, string | number> {
  const { room, seat, players } = scope;
  const g = room.game as Game | undefined;
  // The night, as this viewer can see it change: planning, or resolved (its results are theirs to read).
  const turn = !g ? "-" : room.phase === "night" ? "plan" : "done";
  // The whole configuration (every setting, present and future: shared/presets.ts), whether a deal is fixed, and the host.
  const settings = canonical([snapshotConfig(room.settings), !!room.settings.fixedDeal, room.host, room.preset?.name ?? null]);
  let h = 0;
  for (const c of settings + players.map(p => p.name).join("|")) h = (h * 31 + c.charCodeAt(0)) | 0;
  return {
    r: room.round, ph: room.phase, t: turn, c: `${talkGame(room)}-${chatCount}`,
    v: `${g?.votes.filter(x => x !== null).length ?? 0}-${g?.ready?.filter(Boolean).length ?? 0}`,
    j: g && seat >= 0 ? g.log.filter(e => e.seat === seat).length + Object.keys(g.plans[seat] ?? {}).length : 0,
    s: (h >>> 0).toString(36), d: g ? visibleShown(g.state).length : 0, w: g?.daySwap && g.daySwap.by === seat ? `${g.daySwap.a}-${g.daySwap.b}` : "-",
  };
}
/**
 * The night order in force, as a model can read and change it: every entry with its action id, name, what happens, the
 * characters of the DECK that perform it (never who holds them) and how many cards it stands for; whether the host
 * changed the order; and what the order costs. The order of actions is public; who performs them is not.
 */
export function nightOrderView(deck: RoleId[], custom: readonly string[] | null | undefined) {
  const d = describeOrder(deck, custom);
  return {
    inForce: d.isDefault ? "the default order (derived from each action's phase and constraints)" : "THE HOST'S OWN ORDER (changed from the default)",
    isDefault: d.isDefault,
    entries: d.turns.map(t => ({
      position: t.position, entry: t.entry, action: t.action.id, name: t.action.name, does: t.action.description,
      performedBy: t.performers.map(r => ROLE[r].name),
      cards: t.count,
      kind: t.copyPhase ? "copy phase: made live during planning, against the table as dealt" : t.group ? "group action: every member acts together, as one" : t.copy !== null ? "one copy of an unpacked stack (which card is which copy is fixed at the deal and never told as a number)" : t.count > 1 ? (t.mutating ? "a stack that changes the game: its cards act one after another in an order fixed at the deal" : "a stack that only looks: its cards have no order") : "one card",
      changesTheGame: t.mutating,
      ...(d.isDefault ? {} : { defaultPosition: t.defaultPosition }),
    })),
    warnings: d.issues.filter(i => i.level !== "note").map(i => i.text),
    ...(d.isDefault ? {} : { defaultOrder: d.default }),
    note: "The night is planned by everyone at once and then resolves instantly in this order. Every entry resolves whether a player holds a performing card or it lies in the centre. A copier that became a card acts right after that card's entry (with the group, for a group action). The host can change the order in the lobby (setup_setNightOrder, setup_moveNightAction, setup_unpackNightAction, setup_resetNightOrder).",
  };
}
const encode = (p: Record<string, string | number>) => Object.entries(p).map(([k, x]) => `${k}${x}`).join(".");
export const tick = internalQuery({
  args: { player: v.id("players"), code: v.string() },
  handler: async (ctx, a) => {
    const scope = await loadScope(ctx, { player: a.player }, a.code);
    if (!scope) return null;
    const rows = await chatRows(ctx, scope);
    return { version: encode(versionParts(scope, rows.length)), phase: scope.room.phase, chatCount: rows.length };
  },
});

// ───────────── caveats ─────────────

const has = (deck: RoleId[], pred: (r: RoleId) => boolean) => deck.some(pred);
/** What a deck means for anything a player sees or hears: one warning per mechanic in it. */
export function caveats(deck: RoleId[], rules?: Pick<Rules, "nightNoise">): string[] {
  const out: string[] = [];
  const noise = rules ? noiseWarning(rules) : null;
  if (noise) out.push(noise);
  const any = (...ids: RoleId[]) => ids.some(id => deck.includes(id));
  const movers = deck.filter(r => ROLE[r]?.steps?.some(s => s.effects.some(e => e.kind === "swap" || e.kind === "swapIn" || e.kind === "rotate")) || ROLE[r]?.dayPower === "swap");
  if (movers.length) out.push(`Cards move in this deck (${[...new Set(movers)].map(r => ROLE[r].name).join(", ")}): your own card may have been moved without your knowing, and a moved card takes its team with it. Every look shows a card as it was at that moment.`);
  const dups = [...new Set(deck)].filter(r => deck.filter(x => x === r).length > 1);
  if (dups.length) out.push(`Several copies of ${dups.map(r => ROLE[r].name).join(", ")}: two players can hold the same role and act in the same turn.`);
  const twins = [...new Set(deck)].filter(r => ROLE[r]?.twinOf);
  if (twins.length) out.push(`Shadow twins in this deck: ${twins.map(r => `${ROLE[r].name} (acts ${inTurnOf(r) ? `in the ${ROLE[ROLE[r].twinOf!].name}'s turn` : `exactly as the ${ROLE[ROLE[r].twinOf!].name}, in a turn of its own`}, on the ${TEAM_NAME[ROLE[r].team]}${ROLE[r].looksAs ? `, looks like a ${ROLE[ROLE[r].looksAs!].name}` : ""})`).join("; ")}. A true description of a role's night does not prove its team.`);
  const distorters = [...new Set(deck.filter(r => ROLE[r]?.steps?.some(s => s.effects.some(e => e.kind === "distort"))))];
  if (distorters.length) out.push(`Distortion is in this deck (${distorters.map(r => ROLE[r].name).join(", ")}): a look may have shown a wrong role, and its viewer is never told. Werewolf-team looks and the Herder's count see the truth.`);
  if (any("forger")) out.push("A Forger is in this deck: one proclamation at dawn may be forged, and it looks exactly like the Herald's.");
  if (any("counterfeiter") || any("falsewitness")) out.push("A seal forger (Counterfeiter, False Witness) is in this deck: any sealed message (Signet, Notary) may be forged, identical to a real one until the game ends. Seals name a role, never a player.");
  if (any("eavesdropper")) out.push("An Eavesdropper is in this deck: a Werewolf may hold an exact copy of one role's true night results, so two players can make the same true claim.");
  if (any("biter")) out.push("A Biter is in this deck: a player may have been bitten onto the Werewolf team. They keep their true night results and may know a wolf's seat.");
  if (any("stalkinghorse")) out.push("A Stalking Horse is in this deck: it wakes with the pack and knows what they know. If whoever holds it is eliminated, the Werewolf team wins, even if a Werewolf falls too.");
  if (any("stalwart")) out.push("A Stalwart is in this deck: whoever HOLDS it when the votes are counted cannot be eliminated (others tied with them still fall, and if they alone have the most votes, the next most voted with at least 2 falls instead). it may have been moved, so the player dealt it may no longer be safe.");
  if (any("sire")) out.push("A Sire is in this deck: a Werewolf card is always dealt to the centre, and a Sire dealt to a player swapped it with another player's card. That player is now a Werewolf and was not told, and their own card lies in the centre.");
  if (any("sleeper")) out.push("A Sleeper is in this deck: a Werewolf the pack knows, but who does not know the pack.");
  if (any("torchbearer")) out.push("A Torchbearer is in this deck: a player's card may be shown to everyone at dawn, as the Torchbearer saw it at the end of the night. A disguise, or a card that passes for a Centaur's, fools it.");
  if (any("mule")) out.push("A Mule is in this deck: if whoever HOLDS it is eliminated, so is the player they voted for. If that player is a Werewolf, the Mule's own fall does not count towards the Blood Price.");
  if (any("warder")) out.push("A Warder is in this deck: whoever its holder votes for cannot be eliminated. If that player has the most votes, the next most voted (at least 2) falls instead.");
  if (any("moonstruck")) out.push("A Moonstruck is in this deck: if any player holding a Werewolf card votes for its holder, it becomes a Werewolf before the count, so a Werewolf's vote can hand the Centaurs a Werewolf to eliminate.");
  if (any("denkeeper")) out.push("A Den Keeper is in this deck: a wolf ally (not a Werewolf if eliminated) who, after the moves, saw the current card of every player who believed they were a Werewolf. It may know that a Werewolf's card was moved away without their knowing, or where a Werewolf card went.");
  if (any("ostler")) out.push("An Ostler is in this deck: it may have looked at a centre card, and then had to swap it with some player's card (possibly its own), so a centre card may now sit with a player who was not told.");
  if (any("wrangler")) out.push("A Wrangler is in this deck: it may have blindly swapped two OTHER players' cards (it keeps its own). Neither holder was told, so two players can each honestly report a dealt role that is no longer theirs, and a claimed Wrangler's two seats are worth checking against everyone's claims.");
  if (any("moonthief")) out.push("A Moon-Thief is in this deck: a Werewolf of the pack (its vote-lock swap exists only under the table's day-swap rule, off by default).");
  if (any("hush")) out.push("A Hush is in this deck: once, it can cut one player off for a while, exactly as if their connection dropped. A player going offline may be a real drop or a cut; only the results say.");
  if (has(deck, r => ROLE[r]?.team === "pyre")) out.push(`The Pyre is in this deck: its Kindlers win when a player holding a Phoenix is eliminated, and know where the Phoenix was dealt. A player eager to be voted out, or pushing hard on one seat, may be Pyre.${any("lure") ? " A Lure may have dressed a card (the Phoenix?) as another role tonight." : ""}${any("falsewitness") ? " A False Witness may post a forged seal." : ""}${any("embercarrier") ? " An Ember-Carrier blindly swapped two players' cards in the brood's turn: the Phoenix may have moved to someone who does not know." : ""}${any("heavyhand") ? " A Heavy Hand's vote counts double." : ""}${any("heir") ? " If no player holds a Phoenix at dawn, an Heir's card becomes one." : ""}`);
  if (any("apprentice")) out.push("An Apprentice Sage is in this deck: it learned whether another player was dealt a Sage (or a Moonsage or Hollow Sage, which pass for one). If none was, it read one player's card in the Sage's turn; if one was, it read nothing. So a claimed Apprentice read also claims that no Sage was dealt to a player, which the pack's census can check, and a Sage twin can claim to be the Apprentice.");
  if (any("bellwether")) out.push("A Bellwether is in this deck: if the vote ties for the most votes and whoever HOLDS the Bellwether voted for one of the tied players, only that player is eliminated (before the Blood Price). It may have been moved, so its holder may not know they hold it. A tie between a Werewolf and a Centaur is no longer safe for the pack unless the Bellwether's holder votes their way.");
  if (any("whelp")) out.push("A Whelp is in this deck: a wolf ally. If at dawn no player holds a Werewolf card, the Whelp's card became a Werewolf (its holder was told, with the census), so a game always has a Werewolf at the table if a Whelp is held.");
  if (any("outrider", "strayoutrider")) out.push(`An Outrider is in this deck: at the end of the night (after every move and the bite) it learned how many of its two neighbours are on the Werewolf team at that moment (wolf allies and bitten players included): 0, 1 or 2, never which.${any("strayoutrider") ? " A Stray Outrider (a wolf ally that shows as an Outrider) learned the same true count and may lie about it." : " A count of 0 clears both neighbours."}`);
  if (any("turncoat")) out.push("A Turncoat is in this deck: it looked at up to two players' cards, one at a time, and at the first that showed a character not on the Centaur team it became a passive copy of it (its team, Werewolf or not, its win), without that card's actions or powers. So the Turncoat may now be on the Werewolf team or the Pyre, and it knows one seat that showed it a non-Centaur card. A disguise can fool it.");
  if (any("gleaner", "echo")) out.push("A copier is in this deck (Gleaner: from the centre; Echo: from a player): it may have become any role, with that role's team and powers, and acts in that role's turn. Two players can truthfully claim the same role. A look at a copier's card shows Gleaner or Echo.");
  if (any("palefoal")) out.push("A Pale Foal is in this deck: a Werewolf of the pack that shows as a Foal to every look, so a player read as a Foal is not cleared.");
  if (any("assayer")) out.push("An Assayer is in this deck: it learned whether two other players' cards were on the same team (yes or no, never which team). Two players on the same team may both be foes, and with three teams two foes may differ.");
  if (any("scapegoat")) out.push("A Scapegoat is in this deck: if whoever HOLDS it is eliminated, that does not count against the Centaurs under the Blood Price, so a tie between it and a Werewolf is a Centaur win. Alone, its fall wins nothing for them.");
  if (any("brander")) out.push("A Brander is in this deck: a Kindler who made one card (the Phoenix's?) look like a Werewolf tonight, so a look that showed a Werewolf is not proof.");
  if (any("picket")) out.push("A Picket is in this deck: it learned how many cards moved among its own and its two neighbours', never which. A count of 0 clears swaps from those three seats; any other count leaves them open.");
  if (any("stoker")) out.push("A Stoker is in this deck: a Kindler who, if a Phoenix lay in the centre, swapped it with another player's card. That player holds the Phoenix without knowing it, and their own card lies in the centre.");
  if (any("firefly")) out.push("A Firefly is in this deck: a Pyre card that saw one centre card in the Foal's turn. It wants the Phoenix eliminated but does not know who holds it, and the Kindlers do not know the Firefly.");
  if (any("cuckoo")) out.push("A Cuckoo is in this deck: whoever holds it wins if the egged seat is eliminated and they are not. Pressure on the egged seat may come from them.");
  if (any("oxpecker")) out.push("An Oxpecker is in this deck: whoever holds it wins exactly when the seat it bonded to wins, whatever side that is.");
  return out;
}

/** Which cards count as Werewolves at the count, and which Werewolf-team cards do not: generated from the roster. */
export function werewolfCensus(deck?: RoleId[]): string {
  const ids = deck ? [...new Set(deck)] : ROLES.map(r => r.id);
  const wolves = ids.filter(r => ROLE[r]?.tags.includes("wolf")).map(r => ROLE[r].name);
  const allies = ids.filter(r => ROLE[r]?.team === "werewolf" && !ROLE[r].tags.includes("wolf")).map(r => ROLE[r].name);
  return `Count as Werewolves (for elimination and for the Herder's count): ${wolves.join(", ") || "none"}. On the Werewolf team but NOT Werewolves (eliminating them never wins for the Centaurs): ${allies.join(", ") || "none"}.`;
}

/** The night noise in force, always stated (also when it is off). */
const nightNoiseLine = (rules: Rules) => noiseWarning(rules) ?? "Night noise is 0% at this table: no look is randomly misreported.";

// ───────────── the view ─────────────

export const view = internalQuery({
  args: { player: v.id("players"), code: v.string(), now: v.number(), compact: v.optional(v.boolean()), chatSince: v.optional(v.number()) },
  handler: async (ctx, a) => {
    const scope = await loadScope(ctx, { player: a.player }, a.code);
    if (!scope || !scope.me) return null;
    const { room, players, me, seat } = scope;
    const game = room.game as Game | undefined;
    const now = a.now;
    const names: Names = { players: game ? game.seats.map(id => ({ name: players.find(p => p._id === id)?.name ?? "(left)" })) : players.map(p => ({ name: p.name })) };
    const who = (i: number) => seatName(i, names);
    const slotName = (s: Slot) => (s.k === "c" ? `centre card ${s.i + 1} (index ${s.i})` : who(s.i));
    const rows = await chatRows(ctx, scope);
    const rules = game ? game.state.rules : rulesOf(room.settings.rules);
    const deckIds = publicDeck(game ? shapeOf(game.state).deck! : room.settings.deck);
    const deck = [...new Set(deckIds)].map(id => ({ role: ROLE[id].name, id, team: TEAM_NAME[ROLE[id].team], copies: deckIds.filter(x => x === id).length, ...(inTurnOf(id) ? { actsInTurnOf: ROLE[inTurnOf(id)!].name } : {}) }));
    const ended = room.phase === "ended";
    const mine = game && seat >= 0 ? game.state.dealt[seat] : null;
    const myBite = game?.state.dawn ? game.state.bitten.find(b => b.seat === seat) : undefined;
    const heirEv = game?.log.find(e => e.seat === seat && e.ev.kind === "heir")?.ev;
    const heirMe = heirEv?.kind === "heir" ? heirEv.role ?? "phoenix" : null;
    const timer = (endsAt: number | undefined) => (endsAt === undefined ? null : { endsAt, secondsLeft: secs(endsAt - now) });

    const out: Record<string, unknown> = {
      version: encode(versionParts(scope, rows.length)),
      serverNow: now,
      room: room.code,
      phase: room.phase,
      playtest: room.playtest ? "This is a play-test table: its host may fix the deal and sees every card." : null,
      you: {
        name: me.name, seat: seat >= 0 ? seat : null, host: room.host === me._id,
        watching: game && seat < 0 ? "This round began before you sat down." : null,
        dealt: mine ? roleCard(mine) : null,
        status: !mine ? null : myBite
          ? { bitten: { by: rules.biteNamesBiter ? who(myBite.by) : "(not told)" }, winsBy: "You were bitten: you now win only with the Werewolf team. You are not a Werewolf and have no creature rules." }
          : heirMe === "werewolf" ? { heir: true, winsBy: "No player held a Werewolf card at dawn, so the Whelp's card you hold became a Werewolf: you are a Werewolf, and you win when the Werewolf team wins." }
          : heirMe ? { heir: true, winsBy: "No player held a Phoenix at dawn, so the Heir's card you hold became a Phoenix: if you are eliminated, the Pyre wins." }
          : { winsBy: "By the card you HOLD when the votes are counted (it may have been moved since you were dealt it): its team, or its own rule." },
      },
      players: game
        ? game.seats.map((id, i) => { const p = players.find(x => x._id === id); return { seat: i, name: names.players[i].name, label: who(i), you: i === seat, host: room.host === id, bot: p?.bot ?? false, ai: !!p?.ai, connection: liveness(p, now), ready: room.phase === "day" ? !!game.ready?.[i] : null, voted: room.phase === "vote" ? game.votes[i] !== null : null }; })
        : players.map(p => ({ id: p._id, seat: null, name: p.name, label: p.name, you: p._id === me._id, host: room.host === p._id, bot: p.bot, ai: !!p.ai, sittingOut: !!p.sitOut, connection: liveness(p, now), ready: null, voted: null })),
      connectionNote: `A player shows "offline" after ${Math.round(ONLINE_TIMEOUT_MS / 1000)} s without a heartbeat (the app sends one every few seconds; every MCP call counts). An offline player cannot chat, get ready or vote until they are back.`,
      seating: game ? "Seats are in clockwise order, counted from 0: the player clockwise of seat N is seat N+1, wrapping to seat 0." : "Seats are assigned at random when the game starts.",
      table: a.compact ? null : {
        centreCards: game ? game.state.center.length : room.settings.centerCount, deck, deckSize: deckIds.length,
        /** Cards per team, copies counted (the roster's team order). Public: the deck as built, never where a card is. */
        deckByTeam: rosterOf(deckIds).teams.map(t => ({ team: TEAM_NAME[t.team], cards: t.total })),
        timersSeconds: { nightPlanning: room.settings.duskSeconds, discussion: room.settings.daySeconds, vote: room.settings.voteSeconds ?? 20 },
        /** The preset the setup was loaded from or saved as, and whether it was changed since (null: built by hand). */
        preset: (p => (p ? { name: p.name, builtIn: p.builtIn, modified: p.modified, customNightOrder: p.nightOrder } : null))(loadedFrom(room, me)),
        rules: describeRules(rules).map(r => ({ rule: r.rule, title: r.title, value: r.value, means: r.means })),
        /** Teams with a card that is certain to be dealt to a player (setup_setMustDeal); empty: any card may lie in the centre. */
        requiredCards: describeRequired(deckIds, room.settings.mustDeal),
        werewolves: werewolfCensus(deckIds),
        nightNoise: nightNoiseLine(rules),
        nightOrder: nightOrderView(deckIds, game ? orderOf(game.state) : room.settings.nightOrder),
        caveats: caveats(deckIds, rules),
        /** In the lobby: what must change before game_start will deal (null: ready to start). */
        startProblem: game ? null : deckProblem(room.settings.deck as RoleId[], players.filter(p => !p.sitOut).length, room.settings.centerCount, rules, room.settings.mustDeal),
      },
      learned: null, nightTimeline: null, yourNightSteps: null, copier: null, night: null, proclamations: null, revealed: null, marks: null, day: null, vote: null, result: null,
      chat: chat(scope, rows, a.chatSince ?? 0),
      chatCount: rows.length,
      chatOpen: room.phase === "lobby" || room.phase === "day" || room.phase === "ended" || (room.phase === "vote" && rules.chatDuringVote),
    };
    if (!game) return out;

    if (seat >= 0) {
      // Your own private suspicion tokens (notes_token), only once you have placed some.
      const notes = await ctx.db.query("suspicions").withIndex("player", q => q.eq("room", room._id).eq("round", room.round).eq("player", me._id)).unique();
      const placed = Object.entries(notes?.tokens ?? {}).filter(([, t]) => t.length);
      if (placed.length) out.yourTokens = placed.map(([k, t]) => ({ ...(at => (at.k === "p" ? { seat: at.i, player: who(at.i) } : { center: at.i, card: slotName(at) }))(tokenSlot(k)), tokens: t.map(tokenName), ids: t }));
      const role = ROLE[mine!], progress = game.progress[seat], shape = { ...shapeOf(game.state), deck: deckIds };
      out.learned = game.log.filter(e => e.seat === seat).map(e => describe(ended ? e : redact(e), names, seat) + (ended ? revealHidden(e, names) : ""));
      if (room.phase === "night") {
        // Interchangeable targets (centre cards) are listed in an order of this viewer's own, so no position is a default.
        const order = seededRng((game.dealSeed ?? 0) ^ (seat * 7919 + 1));
        const render = (role: typeof ROLE[string], progress: Progress, plans: Record<string, StepPlan>, as?: RoleId) => (role.steps ?? []).map((step, i) => {
          const done = progress.done || i < progress.step;
          if (done) return { step: step.id, title: step.title, status: "done", ...(as ? { as } : {}) };
          if (isAuto(step)) return { step: step.id, title: step.title, status: "automatic: happens by itself when the night resolves", ...(as ? { as } : {}) };
          const src = condSource(role, step.id), seen = src ? progress.seen[src.id] : undefined;
          const plan = plans[step.id] as StepPlan | undefined;
          const raw = legalTargets(step, seat, shape), roles = legalRoles(step, shape.deck!, role.id);
          const targets = [...raw.filter(t => t.k === "p"), ...shuffle(raw.filter(t => t.k === "c"), order)];
          const optional = !!step.optional;
          const decisionFor = (n: number) => (step.pick ? { kind: "pick", targets: targets.slice(n, n + pickCount(step, shape)), ...(step.names ? { role: roles[0] } : {}) } : step.names ? { kind: "name", role: roles[0] } : { kind: "do" });
          const possible = [...new Set(shape.deck!)];
          const vars = varsFor(role, step.id, rules), aims = targetVars(step, seat, shape, vars);
          const canUse = vars.map(x => ({ var: x.id, holds: x.type, what: x.label, as: [...(aims.includes(x) ? ["target"] : []), ...(step.names && x.type === "roles" ? ["role"] : []), "condition"] }));
          const lead = aims.find(x => !x.picked);
          return {
            step: step.id, title: step.title, ...(as ? { as, plansWith: `night_planStep { "step": "${step.id}", "as": "${as}", "plan": ... }` } : {}),
            status: plan ? "rule written (you can change it until planning ends)" : "NO RULE: a random legal decision is made for you when the night resolves",
            note: step.onlyIfAlone ? "Only happens if no other player was dealt a card of the pack; if it does not happen, you are told."
              : step.ifNotDealt ? `Only happens if no other player was dealt a ${ROLE[step.ifNotDealt]?.name ?? step.ifNotDealt} (or a card that passes for one); your first step tells you which.`
              : step.unlessCopied ? "Only happens if your first look did not make you a copy (it showed a Centaur-team card)." : step.insteadOf ? "Only happens if you decline the step before." : step.onlyAfter ? "Only happens if you do the step before, and then it cannot be skipped." : null,
            choices: [
              ...(step.pick ? [{ kind: "pick", targetsNeeded: pickCount(step, shape), orByRule: { kind: "pick", targets: [], random: { avoid: ["known"] }, ...(step.names ? { role: roles[0] } : {}), means: "draw the targets at random among the legal ones when your action resolves, leaving out the seats you are told of tonight (e.g. your pack); avoid may also hold \"seen\", or be empty" }, legalTargets: targets.map(t => ({ slot: t, label: slotLabelOf(t), is: t.k === "p" && t.i === seat ? "your own card" : slotName(t) })), ...(step.names ? { alsoName: "a role from legalRoles, as \"role\"" } : {}) }] : step.names ? [{ kind: "name", means: "name a role from legalRoles, as \"role\"" }] : [{ kind: "do", means: step.doLabel ?? "Do it" }]),
              ...(optional ? [{ kind: "skip", means: step.skipLabel ?? "Skip" }] : []),
            ],
            mandatory: !optional,
            legalRoles: step.names ? roles.map(r => ({ id: r, name: ROLE[r].name })) : null,
            ...(src ? (seen ? { youSaw: seen.map(r => ROLE[r].name) } : {
              canBranchOn: `what you will see at step "${src.id}"`, possibleCards: possible,
              exampleConditionalPlan: { step: step.id, ...(as ? { as } : {}), plan: { branches: [{ roles: possible.filter(r => ROLE[r].team === "werewolf"), decision: optional ? { kind: "skip" } : decisionFor(1) }], otherwise: decisionFor(0) } },
            }) : {}),
            // What the earlier steps will have told by the time this one resolves (shared/nightVars.ts).
            ...(canUse.length ? { canUse, ...(lead ? { exampleWithVariable: { step: step.id, ...(as ? { as } : {}), plan: { branches: [{ when: [{ var: lead.id, some: false }], decision: optional ? { kind: "skip" } : decisionFor(0) }], otherwise: { ...decisionFor(0), targets: [{ var: lead.id }, ...targets.slice(1, pickCount(step, shape))] } } } } : {}) } : {}),
            queuedPlan: plan ?? null,
          };
        });
        out.yourNightSteps = render(role, progress, game.plans[seat]);
        // A copier: first its copy (made the moment its rule is set), then the steps of the card it copied.
        if (role.steps?.some(st => st.effects.some(e => e.kind === "adopt"))) {
          const became = game.state.adopted[String(seat)];
          const plans = game.adoptPlans?.[seat] ?? {};
          if (became) {
            const acts = !ROLE[became].steps?.some(st => st.effects.some(e => e.kind === "adopt")) && !!ROLE[became].steps;
            if (acts) (out.yourNightSteps as unknown[]).push(...render(ROLE[became], game.adoptProgress?.[seat] ?? freshProgress(), plans[became] ?? {}, became));
            out.copier = { became: ROLE[became].name, note: acts ? `You are now a copy of the ${ROLE[became].name}. Write the rules for its steps (marked "as") before planning ends: night_planStep with "as": "${became}".` : `You are now a copy of the ${ROLE[became].name}: you are on its team and have nothing further to do tonight.` };
          } else {
            // Every role in the DECK, never the actual deal: listing the dealt centre would tell a Gleaner what lies there.
            out.copier = {
              became: null,
              note: "COPY FIRST: set the rule for your copy step now (night_planStep). The copy is made at once, against the table as dealt, and cannot be changed; you are told the card you copied and then write its rules in the time that is left. If you have not copied when planning ends, a random card is copied and its action runs on random decisions.",
              mayBecome: copierOptions(shape.deck!, role.id).map(r => ROLE[r].name),
            };
          }
        }
      }
    }

    out.proclamations = visibleShown(game.state).map(s => ({
      cards: s.slots.map(x => cardOf(x, names, -1)), atLeastOneIs: ROLE[s.role].name,
      says: `At least one of ${s.slots.map(x => cardOf(x, names, -1)).join(" and ")} is ${aRole(s.role)}.`,
      madeDuring: "the night (published at dawn)",
      ...(ended && s.forged ? { FORGED: "This proclamation was the Forger's." } : {}),
      note: "Not proof: a Forger's proclamation looks exactly the same (this deck has one, possibly in the centre). A real one was true at that moment of the night as its maker saw it (distortion applies); later turns may have moved the cards.",
    }));
    out.revealed = game.state.dawn && visibleRevealed(game.state).length ? visibleRevealed(game.state).map(r => ({ says: `${who(r.seat)} was seen holding ${aRole(r.role)} at the end of the night, and everyone was shown it.`, seat: r.seat, role: ROLE[r.role].name, note: "A Torchbearer revealed it. A disguise or a card that passes for another may have fooled it." })) : null;
    out.marks = game.state.dawn ? publicMarks(game.state).map(m => ({ what: m.label, on: who(m.seat), seat: m.seat, note: m.role === "cuckoo" ? "Whoever holds this Cuckoo card when the votes are counted wins if this seat is eliminated and they are not." : null })) : null;

    if (room.phase === "night") {
      out.night = {
        planning: timer(game.planEndsAt),
        youAreReady: seat >= 0 ? !!game.planReady?.[seat] : null,
        note: "The night is ONE planning phase for everyone, then it resolves at once: there are no turns and nothing is decided live. Write a rule for each step in yourNightSteps (night_planStep), then night_ready { \"ready\": true }. The night resolves when the timer runs out or as soon as every seated human is ready; then room_view shows nightTimeline (where your events sat in the night and what you learned). Nobody sees who is ready. Chat is closed until day.",
      };
    }
    // After the night: the public sequence of the night's entries with this player's own events placed in it.
    if (game.state.dawn && seat >= 0) {
      out.nightTimeline = nightTimeline(orderOf(game.state), deckIds, game.log.filter(e => e.seat === seat), rules.revealInstance, ended ? e => e : redact).map(r => ({
        position: r.position, action: r.action, name: r.name, cards: r.count,
        yourEvents: r.events.map(e => describe(e, names, seat) + (e.via === "forced" ? " (random: you left no rule)" : "") + (ended ? revealHidden(e, names) : "")),
        ...(r.instance ? { yourPlaceInThisStack: `${r.instance.n} of ${r.instance.of}` } : {}),
      }));
    }
    const actingOf = (i: number) => actingRole(game.state, i);
    const dayPower = mine && !game.powerUsed?.[seat] ? ROLE[actingOf(seat)].dayPower : undefined;
    const swapInfo = mine && ROLE[actingOf(seat)].dayPower === "swap" && rules.daySwap ? (game.daySwap?.by === seat ? { a: who(game.daySwap.a), b: who(game.daySwap.b), note: "Made the instant the vote phase ends. Change it with day_queueSwap, cancel with day_clearSwap." } : { none: "You may queue a swap with day_queueSwap { a, b } (two other players' seats)." }) : null;
    const humans = seatedHumans(game, players);
    if (room.phase === "day") {
      const op = game.opening && !game.opening.done ? game.opening : null;
      out.day = {
        opening: op ? {
          ...timer(op.until),
          yourStatement: seat >= 0 ? op.statements[seat]?.text ?? null : null,
          note: seat >= 0 && op.statements[seat] ? "Your opening statement is in. All statements are revealed together, in seat order, once every player has posted or the window ends; then free chat opens. Nobody can see who has posted." : "OPENING STATEMENTS: post exactly ONE message now with chat_send (your claim). It is held unseen and revealed together with everyone's, in seat order, when all are in or the window ends. Free chat, day_ready and sealed messages open after the reveal.",
        } : null,
        discussionEnds: timer(game.dayEndsAt),
        ready: game.seats.flatMap((_, i) => (game.ready?.[i] ? [who(i)] : [])),
        /** Only the seated humans the table waits for: bots are never waited for. */
        notReady: humans.flatMap(i => (!game.ready?.[i] ? [who(i)] : [])),
        youAreReady: seat >= 0 ? !!game.ready?.[seat] : null,
        yourSwap: swapInfo,
        yourCut: dayPower === "cut" ? `You may cut one player off for ${rules.cutSeconds} s with day_cutLine { "seat": n } (once).` : null,
        warning: deckIds.includes("sporeling") ? "If you vote for whoever holds the Sporeling and they are eliminated, you lose." : null,
        note: `Discussion. Voting is NOT open yet. The vote phase (${room.settings.voteSeconds ?? 20} s) starts when this timer runs out, when the host ends the discussion, or as soon as every seated human is ready (day_ready { "ready": true }).`,
      };
    }
    if (room.phase === "vote") {
      out.vote = {
        ends: timer(game.voteEndsAt),
        yourVote: seat >= 0 && game.votes[seat] !== null ? { seat: game.votes[seat], name: who(game.votes[seat]!) } : null,
        haveVoted: game.votes.flatMap((x, i) => (x !== null ? [who(i)] : [])),
        notYetVoted: humans.flatMap(i => (game.votes[i] === null ? [who(i)] : [])),
        yourSwap: swapInfo,
        yourCut: dayPower === "cut" && rules.cutDuringVote ? `You may still cut one player off with day_cutLine { "seat": n } (once).` : null,
        warning: deckIds.includes("sporeling") ? "If you vote for whoever holds the Sporeling and they are eliminated, you lose." : null,
        note: `Vote now with day_vote { "seat": n } (anyone but yourself); you may change it until the phase ends. It ends when the timer runs out or once every seated human has voted. Anyone who has not voted then gets a random vote, marked as such in the results. Chat is ${rules.chatDuringVote ? "open" : "closed"} during the vote.`,
      };
    }
    if (ended && game.outcome) {
      const o = game.outcome, s = game.state;
      out.result = {
        headline: o.headline, notes: o.notes, winningTeam: o.winningTeam, pyreWon: o.pyreWon ?? o.burned,
        youWon: seat >= 0 ? o.winners.includes(seat) : null,
        why: seat >= 0 ? o.why[seat] : null,
        eliminated: o.deaths.map(who),
        bloodPrice: { werewolvesEliminated: o.wolvesDown, centaursEliminated: o.centaursDown, ruleOn: s.rules.bloodPrice },
        ...(o.hunt ? { kindlerHunt: { kindlersHeld: o.hunt.held, kindlersEliminated: o.hunt.down } } : {}),
        seats: game.seats.map((_, i) => ({
          seat: i, name: names.players[i].name, dealt: ROLE[s.dealt[i]].name, endedHolding: ROLE[s.cards[i]].name, endedOnTeam: TEAM_NAME[o.teams[i]],
          won: o.winners.includes(i), why: o.why[i],
          votedFor: who(game.votes[i]!), voteWasRandom: game.forcedVotes.includes(i), votesReceived: o.tally[i], eliminated: o.deaths.includes(i),
          became: s.adopted[String(i)] ? ROLE[s.adopted[String(i)]].name : null,
          endedHoldingCopyOf: s.adopted[String(s.inst[i])] ? ROLE[s.adopted[String(s.inst[i])]].name : null,
          heldPhoenix: isPhoenix(s, s.inst[i]),
          summary: `dealt ${ROLE[s.dealt[i]].name}${s.adopted[String(i)] ? `, became ${ROLE[s.adopted[String(i)]].name}` : ""}, ended holding ${ROLE[s.cards[i]].name}${s.adopted[String(s.inst[i])] ? ` (a copy of ${ROLE[s.adopted[String(s.inst[i])]].name})` : ""}, on the ${TEAM_NAME[o.teams[i]]}: ${o.why[i]}`,
          bitten: s.bitten.some(b => b.seat === i),
          cutOff: (game.seatEffects ?? []).filter(e => e.seat === i).map(e => ({ by: who(e.by), forSeconds: Math.round((e.until - e.from) / 1000), at: e.from })),
        })),
        votes: game.seats.map((_, i) => voteLine(i, game.votes[i]!, game.forcedVotes.includes(i), names)),
        centre: s.center.map(r => ROLE[r].name),
        dealtCentre: s.dealtCenter.map(r => ROLE[r].name),
        marks: Object.entries(s.marks).map(([inst, i]) => ({ card: ROLE[s.instRole[Number(inst)]]?.name ?? inst, seat: i, on: who(i) })),
        daySwap: game.daySwap ? { by: who(game.daySwap.by), swapped: [who(game.daySwap.a), who(game.daySwap.b)] } : null,
        dealSeed: game.dealSeed ?? null,
        heldInstances: { seats: s.inst, centre: s.cinst, note: "The physical card each seat (and centre slot) holds at the end: instance i < players was dealt to seat i, instance players + n to centre card n + 1." },
        scenario: { fingerprint: game.fingerprint ?? null, dealSeed: game.dealSeed ?? null, nightSeed: game.nightSeed ?? null, dealt: s.dealt.map(r => ROLE[r].name), dealtCentre: s.dealtCenter.map(r => ROLE[r].name), note: "Runs with the same fingerprint had the same deal, night seed and night (every action and result): only the day differed." },
        nightLog: game.log.map(e => `[${e.turn > nightLength(game) ? (e.step === "day" ? "Day" : "Dawn") : actionName(entryAction(orderOf(game.state)[e.turn - 1] ?? "?"))}] ${describe(e, names, -1)}${revealHidden(e, names)}${e.via === "forced" ? " (random: no rule)" : ""}${e.hidden?.instance ? ` (acted ${e.hidden.instance.n} of ${e.hidden.instance.of} in this stack)` : ""}`),
      };
    }
    return out;
  },
});

export const RULES = `CENTAUR WEREWOLF: how to play

One night, one day of discussion, one vote.
- Each player is dealt one card face down; extra cards lie face down in the centre. You know only your own card.
- NIGHT. One PLANNING phase for everyone at once, then the whole night resolves instantly. After the deal you read your card and have the table's planning time (room_view night.planning) to write the RULES for your night action: one rule per step (night_planStep), conditional where a step can depend on a card you will see. There are no turns and nothing is decided live: when planning ends (its timer, or as soon as every seated human has said night_ready), the game carries out every night action of the deck in the table's night order, using everyone's rules. A step you left without a rule gets a uniformly random legal decision (for an optional step, declining is one of the equally likely choices), marked as such in your timeline. The night's length does not depend on the number of roles.
- AFTER THE NIGHT. room_view nightTimeline is the public sequence of the night's entries with YOUR events placed where they happened and what you learned at each. Other players' events never appear.
- NIGHT ORDER. The night resolves in the table's night order, a list of entries; each is a night action that some card of the deck performs (it resolves whether a player holds such a card or it lies in the centre). By default the order is derived from what each action is for: the copy phase first; then teams gather and every disguise or distortion is cast; then looks (cards read as dealt); then steals and swaps; then reads of the table as the movers left it; then the late mover; then the last word (the watch, the overheard copy, the bite). The HOST MAY CHANGE IT in the lobby, so do not assume the default: the order in force, each entry's action, the cards of the deck that perform it and any warning are in room_view table.nightOrder and rules_read thisTable.nightOrder. An order that breaks a convention still plays and carries a warning naming the consequence; only an order whose copy phase is not first is refused. The order is public; who performs each action is not.
- GROUPS AND STACKS. A GROUP action is one entry performed together by all its members: "The pack wakes" (every pack card learns the pack and the census, once), "The allies learn the Werewolves" (every wolf ally outside the pack, except the Poacher) and "The brood gathers" (the Kindlers). A pack card with a power has two actions: the pack's, and its own at its own place in the order. When several cards of the deck perform the same ordinary action (two Sages; a Sage and its twin) their copies are a STACK: one entry. A twin that moves cards (Horse Thief, Dusk Rustler, Drover) is not in its original's stack: it has its own entry. In a stack that only looks, the copies have no order at all. In a stack that changes the game (swaps, disguises, bites), the copies act one after another in an order fixed at the deal; you are NOT told which copy you were (your timeline shows only that you acted with that entry) unless the table rule "Reveal the order within a stack" is on. The host may unpack a stack so each copy has its own place; then your timeline shows which place was yours.
- DAWN. Proclamations (and, with a Cuckoo, the egg) are published; a bitten player, or an Heir whose card became a Phoenix, is told privately.
- DISCUSSION. With the "Opening statements" rule, it opens with one held message from each player, all revealed together in seat order; then free chat. Everyone talks in chat. Voting is not open yet. It ends when its timer runs out, when the host ends it, or as soon as every seated human is ready (day_ready { "ready": true }); everyone sees who is ready.
- VOTE. A separate timed phase (20 s by default). Vote for one other player with day_vote { "seat": n }; you may change it until the phase ends. It ends when its timer runs out or once every seated human has voted. A player who has not voted then gets a uniformly random vote (anyone but themselves), marked "did not vote in time: voted at random" in the results. Chat is closed during the vote unless the table rule opens it.
- COUNT. All players tied on the most votes are eliminated (every one of them), if that is at least the table's "Votes to eliminate" (2 by default); otherwise nobody is. A Moon-Thief's queued swap happens the instant the vote phase ends, before anything is counted.

Cards, looks and what you know
- A look shows a card AS IT IS AT THAT MOMENT of the night. Later actions may move it.
- Night actions can move cards. Your own card may be swapped away without you knowing. A moved card takes its team with it: the card you HOLD when the votes are counted decides your team (unless you were bitten or became an Imago). Several roles MUST swap (Pickpocket, Drifter, Poacher, Latecomer).
- Distortion: Glamour (a chosen role on a card) and Will-o'-Wisp (a random wrong role on a card) make every look at that card show a wrong role until dawn, wherever the card moves; Mistweaver (a chosen role) and Fogbank (random) make every centre card ONE player looks at tonight show a wrong role. The victim is never told. A distorted look also distorts what a proclamation publishes and what a conditional plan branches on (it branches on what you SAW). The Werewolf team's own looks and the Herder's count always see the truth. The latest distortion of a card wins; a veil on the viewer is applied last. The results show both what was seen and what was true.
- Night noise (table rule "Night noise", a percentage; 0 = off; the level in force is in room_view table.nightNoise and rules_read thisTable.nightNoise): about that percentage of night looks at a card show a random card from the deck instead of the card looked at (any card of the deck, each equally likely; it may happen to match, so slightly fewer looks are actually wrong). A team-only look then reports that random card's team. Every look is a separate draw; it strikes every team alike (the Werewolf team's looks too); nobody is told when it happens, so your own "learned" lines may be wrong, and so may another player's honest claim. CARD LOOKS ONLY, with one exception: a copier (Gleaner, Echo) always sees the card it copies, because it then plays that card's action. A look at a card you have just taken (Poacher, Cutpurse, Drifter) is noisy like any other: you can be wrong about the card you hold. Nothing else is ever noisy: counts, the census, pack and seat knowledge, movement notices, proclamations and dawn notices. Only what is TOLD changes: the card is untouched, and your actions operate on the real card whatever you believe it is (a bite, a swap, the Herder's count, who wins), so an outcome can contradict what you were told. A conditional plan branches on what you were told. A sealed report (Notary) reports what its author was told it saw, not the underlying truth, so noise can make an honest report false. The results mark every look that noise changed ("NIGHT NOISE: told X, was Y").
- Wolf allies (Werewolf team, not Werewolves: Moonsage, Stray Herder, Spooker, Hush, Whisperer and the like) wake together in the group action "The allies learn the Werewolves": each learns which seats were DEALT Werewolf cards, those outside the pack (Hollow Sage, Dun Foal, Dusk Rustler) included. It is one-way: the Werewolves do not learn who their allies are. The Poacher, which trades its card away, is not told. The Stalking Horse and Grey Herder wake with the pack instead.
- Twins: Moonsage, Pale Herald, Stray Herder and Stray Outrider show as their original to every look; Dun Foal and Dusk Rustler show as themselves.
- Copiers (Gleaner: from a centre card; Echo: from a player): the copy phase opens the night and coincides with planning. Your copy is the one thing that happens DURING planning: the moment you set the rule for your copy step (night_planStep) the copy is made, against the table exactly as dealt (nothing has acted yet, so no disguise can affect it, and the look is never noisy), and it cannot be changed. You are told the card you copied: you are that card for the rest of the game (its team, Werewolf or not, win rule, powers) and you then write the rules for its night action in the time left (night_planStep with "as": its id), like anyone dealt it. Your copied action resolves right after the original card's entry in the night order (with the group, for the pack or the brood); several copiers of one card act in the order of their copy actions. If you copy another copier's card you get no night action and simply join that card's team. If you have not copied when planning ends, a random card is copied and its action runs on random decisions. Nobody can see that you are copying. A look at a copier's card shows its own face; if the card moves, its new holder holds the copy.
- The Pyre: the Phoenix wants to be eliminated; Kindlers (Kindler, Lure, False Witness, Ember-Carrier, Heavy Hand, Heir) wake together in the group action "The brood gathers", learning where the Phoenix was DEALT and who the other Kindlers were dealt to, and win when a Phoenix holder is eliminated. The Phoenix does not know the Kindlers unless the table rule says so.
- Evidence: the game never publishes a plain confirmation. What it vouches for in public is indirect, ambiguous and fakeable, and the deck always holds a card that could have faked it (possibly in the centre).
- Proclamations (Herald, Pale Herald) say "at least one of these two centre cards is a <role>" (the role one of the two showed, chosen at random), at dawn, anonymous. A deck with a Herald always holds a Forger, whose forged proclamations look exactly the same.
- Seals: a sealed message is signed by a role only, "sealed: the Signet" / "sealed: the Notary": no name, no seat, until the game ends (the poster sees "yours"). Signet: free text. Notary: a report composed by the game from its night look at two players, "at least one of <A>'s and <B>'s cards was a <role>". A deck with a Signet or Notary always holds a seal forger (Counterfeiter, False Witness), whose seals look exactly the same.
- Connections: a player goes offline after a short time without a heartbeat and comes back when they reconnect. With a Hush in the deck, a drop may be a deliberate cut; nothing tells the two apart until the results. Nothing typed while cut off is delivered later; a vote not cast in time is random.
- What "blind" roles do not learn: the Spooker, Pickpocket, Latecomer, Stablemate, Nomad, Wrangler and Ember-Carrier see none of the cards they move or take (the Wrangler and Ember-Carrier swap two OTHER players' cards and keep their own); the Sentry learns only WHETHER nearby cards moved, not what they are; the Herder learns only HOW MANY Werewolf cards lie in the centre, not which; the wolf allies are told every Werewolf's seat, and the Werewolves do not know who their allies are; the census tells the pack which roles were dealt to the centre, not where; the Elderbark learns which seats were DEALT creatures, not what they hold now; a bitten player is not told what the Biter holds.

How the game is decided (in this order)
1. Swap: the Moon-Thief's queued swap, only if the table's day-swap rule is on (off by default).
2. Tally: votes, weighted by the card each voter holds (Chiron and Heavy Hand count twice). Every seat tied on the most votes is eliminated, if that is enough votes; but if they tie and whoever holds the Bellwether voted for one of the tied seats, only that seat is.
3. Teams: a bitten seat is on the Werewolf team; everyone else is on the team of the card they hold (a copier's card: the team of what it copied).
4. Main result (Centaurs v. Werewolves):
   a. If an eliminated player holds a Stalking Horse, the Werewolf team wins.
   b. If nobody at all is on the Werewolf team (no Werewolf-team card held, nobody bitten): the KINDLER HUNT, if any Pyre card is held (rule "The Kindler hunt", on by default): the Centaurs hunt Werewolves first and, with none to face, Kindlers. They win if a Kindler falls (with Blood Price, more Kindlers than Centaurs) and no Phoenix burns; if a Phoenix burns only the Pyre wins. Facing a Phoenix with no Kindlers, they win if it does not burn. Facing Kindlers with no Phoenix, the Pyre wins if no Kindler falls. Otherwise no team wins. Nobody is told that there is no Werewolf team, and with one at the table a Kindler's elimination never wins for the Centaurs.
      With no Pyre card held, or the rule off: the Centaurs win if nobody is eliminated; if someone is, no main team wins.
   NO WEREWOLF HELD: if no player holds a Werewolf card but someone is on the Werewolf team, every Werewolf-team player (a wolf ally's holder, a bitten player) counts as a Werewolf in 4c, so eliminating one can win for the Centaurs, and nobody eliminated is a Werewolf-team win.
   c. Otherwise, with the Blood Price rule: the Centaurs win only if more Werewolf cards than Centaur-team players are eliminated (a Werewolf and a Centaur tied and eliminated is a Werewolf-team win). Without it: the Centaurs win if any Werewolf card is eliminated. If the Centaurs do not win, the Werewolf team does.
   Every member of the winning team wins, alive or dead. While a Werewolf card is held, eliminating a Werewolf-team card that is not a Werewolf never wins for the Centaurs. Pyre and loner cards count as neither Werewolves nor Centaurs.
   ${werewolfCensus()}
5. The burning: if a player holding a Phoenix card is eliminated (or, if no player holds one, under the table rule and outside a Kindler hunt, if a Kindler is), the Pyre wins: every player holding a Pyre card, alive or dead. With the "A burning denies the wolves" rule (on by default): the Werewolf team cannot win (even by the Stalking Horse), and the Centaurs keep their win only if it came from 4c (a Werewolf eliminated, Blood Price as usual); otherwise no main team wins.
6. Loners win alongside: the Cuckoo holder wins if the seat its card's egg is on is eliminated and they are not; then the Oxpecker holder wins if the seat its card bonded to is a winner.
After the game, room_view's "result" says for every seat the card dealt, the card held at the end, the team ended on, whether they won and why, how they voted (and whether the vote was random), and any cut.

Writing your night rules (tools night_planStep, night_ready)
- Call room_view: "yourNightSteps" lists each step, its legal choices, whether it is mandatory, and whether it has a rule. "night.planning" counts down. Write every rule, then night_ready { "ready": true }.
- Unconditional: { "step": "<id>", "plan": { "branches": [], "otherwise": <decision> } }
- A decision is { "kind": "pick", "targets": [<slot>, ...] } with exactly "targetsNeeded" slots copied from "legalTargets" (add "role": "<id>" from "legalRoles" at a step that also names a role), or { "kind": "name", "role": "<id>" } at a step that only names a role, or { "kind": "do" }, or { "kind": "skip" } (optional steps only). A slot is { "k": "p", "i": <seat> } for a player or { "k": "c", "i": <index from 0> } for a centre card ("centre card 1" is index 0).
- Target RULE instead of fixed targets: { "kind": "pick", "targets": [], "random": { "avoid": ["known"] } } draws the targets at random among the legal ones when your action resolves, leaving out where possible the seats you are told of tonight ("known": your pack, your fellow Kindlers, the Werewolves if you are their ally) and/or the cards you have already looked at ("seen"). Use it when the right target depends on what you only learn as the night resolves: a pack card that must not waste its own action on a packmate avoids "known".
- Conditional on a card you will see: a step that says "canBranchOn" may depend on the card seen at the earlier step of the same action; "exampleConditionalPlan" is a ready-to-edit example built from your legal choices:
  { "step": "trade", "plan": { "branches": [ { "roles": ["werewolf", "tracker"], "decision": { "kind": "skip" } } ], "otherwise": { "kind": "do" } } }
  The first branch whose roles include the card you saw applies; "otherwise" covers every other card. Role ids are in table.deck. A branch whose cards are all named by an earlier branch never applies.
- VARIABLES: a step's "canUse" lists what your earlier steps will have told you by the time it resolves (typed: cards, roles, teams, flag, number). Use one as a target, { "var": "gather.phoenix" } in place of a slot; as a role to name, "role": { "var": "pack.centre" }; or as a condition, a branch's "when" (all must hold). A Lure that dresses the Phoenix as a Werewolf, or itself if no player was dealt one:
  { "step": "lure", "plan": { "branches": [ { "when": [{ "var": "gather.phoenix", "some": false }], "decision": { "kind": "pick", "targets": [{ "k": "p", "i": <your seat> }], "role": "sage" } } ], "otherwise": { "kind": "pick", "targets": [{ "var": "gather.phoenix" }], "role": "werewolf" } } }
  Conditions by type: cards { "var", "some": true | false } or { "var", "has": <slot or { "var" }> } or { "var", "min", "max" } (how many: "min": 2 means several); roles { "var", "roles": [ids] } (or "some"); teams { "var", "teams": [...] }; flag { "var", "is": true | false }; number { "var", "min", "max" }. A target may leave some out: { "var": "follow.swapped", "except": "gather.phoenix" }; "random.avoid" may name a cards variable too. A variable that holds several (two Phoenixes dealt) gives one at random, or with "nearest": true the first clockwise from you. A decision whose variable holds nothing usable is passed over for the next that applies; if none is left, that part is drawn at random. Variables hold what you were TOLD.
- Steps that only happen in some cases (a lone wolf's scent) need no condition from you: write the rule, and if the step does not happen you are told why.
- After the night, "nightTimeline" lists what you did and saw at each entry, which branch of your rule applied, any step that turned out not to happen (and why), and which decisions were random because you left no rule.

Day
- chat_send posts to the whole table. Claims can be lies. Name players with seat numbers ("Bo (seat 1)").
- day_ready { "ready": true } says you are done talking. The vote opens when everyone is ready, or on the timer.
- day_vote { "seat": <number> } during the VOTE phase only.
- The player dealt the Moon-Thief may queue a swap during discussion or the vote: day_queueSwap { "a": <seat>, "b": <seat> }. The player dealt Hush may cut a player off once: day_cutLine { "seat": <seat> }. Signet, Notary and Counterfeiter post sealed messages (chat_sendSigned, chat_sendReport, chat_forgeSeal).
- Private notes: notes_token { "seat": <seat> or "center": <centre card index>, "token": "werewolf" | "team:werewolf" | …, "on": true | false } puts your own suspicion token on a seat or a centre card (only you ever see it; room_view yourTokens shows them back). Optional: use it if it helps you keep track.

Setting the table up (lobby; host permission)
- A preset is a whole setup: the deck in its order, the centre cards, the timers, every rule and the night order. preset_list shows the built-in ones (the research decks with their recommended rules) and your person's own; preset_load { "preset": <id> } replaces the table's setup with one, and preset_load { "text": <code or JSON> } with one given as text. It reports what it left out (cards or settings that no longer exist) and what the deck still needs. setup_useRecommended loads the built-in for this table's size. Saving, renaming and deleting presets are for the person at the app.

Waiting and reading
- room_wait { "version": <latest>, "until": "any" | "phase" | "chat" | "turn" } ("turn": the night resolving, or a new phase) returns as soon as that kind of thing changes, or after a few seconds with "changed": false: then call it again. Every countdown in room_view has an absolute "endsAt" and "secondsLeft", computed against "serverNow".
- room_view { "compact": true, "chatSince": <chatCount you last saw> } returns only what is new in the chat and leaves out the deck, rules and night order. The chat is the current game's only: it starts empty (chatCount 0, numbering from 0) each time the table returns to the lobby for a new game.
- A tool that cannot be used right now answers with the reason. If the server cannot be reached (HTTP 503), your connection has dropped: wait and try again.`;

/** The part of RULES about the game itself (not the MCP tools), for AI players' requests (shared/ai.ts). */
export const GAME_RULES = RULES.slice(0, RULES.indexOf("Writing your night rules")).trim();

export const rules = internalQuery({
  args: { player: v.id("players"), code: v.string() },
  handler: async (ctx, a) => {
    const scope = await loadScope(ctx, { player: a.player as Id<"players"> }, a.code);
    if (!scope) return null;
    const game = scope.room.game as Game | undefined;
    const deck = publicDeck(game ? shapeOf(game.state).deck! : scope.room.settings.deck);
    const rules = game ? game.state.rules : rulesOf(scope.room.settings.rules);
    const nightOrder = nightOrderView(deck, game ? orderOf(game.state) : scope.room.settings.nightOrder);
    return {
      rules: RULES,
      thisTable: {
        players: scope.players.length, centreCards: game ? game.state.center.length : scope.room.settings.centerCount,
        nightOrder,
        timersSeconds: { nightPlanning: scope.room.settings.duskSeconds, discussion: scope.room.settings.daySeconds, vote: scope.room.settings.voteSeconds ?? 20 },
        playtest: scope.room.playtest ? "This is a play-test table: its host may fix the deal and sees every card." : null,
        ruleSettings: describeRules(rules).map(r => ({ rule: r.rule, title: r.title, value: r.value, isDefault: r.isDefault, means: r.means })),
        requiredCards: describeRequired(deck, scope.room.settings.mustDeal),
        werewolves: werewolfCensus(deck),
        nightNoise: nightNoiseLine(rules),
        caveats: caveats(deck, rules),
      },
      rolesInThisDeck: [...new Set(deck)].map(id => ({ ...roleCard(id), copies: deck.filter(x => x === id).length, actsAtNight: !!ROLE[id].steps, nightActions: (ROLE[id].night ?? []).map(actionName), ...(inTurnOf(id) ? { actsInTurnOf: ROLE[inTurnOf(id)!].name } : {}) })),
    };
  },
});
