/**
 * Night actions: what happens at night, as entities of their own, separate from the characters that perform them.
 *
 * A night action has an id, a name, a player-facing description and a script of steps built from the effect primitives
 * of shared/roles.ts. A character REFERENCES the actions it performs (`RoleDef.night`, in the order it performs them):
 * none, one or several. Every character has an action of its own, even one that mirrors another (MIRRORS below), and
 * only a GROUP action has several (every pack card performs `pack`). Nothing here names a character: who performs an action is read from the
 * roles, so the same action can be handed to a new card without touching this file.
 *
 * WHERE an action sits in the night is declared here too, as reasons rather than numbers:
 *  - a `phase` (NIGHT_PHASES, in order): the broad reason it sits where it does;
 *  - `after` / `before`: explicit constraints against other named actions, each with its consequence.
 * The default order is derived from these (shared/nightOrder.ts): a stable topological sort, ties broken by phase and
 * then by the order of declaration in NIGHT_ACTIONS below. A table may replace it with its own order (a room setting).
 *
 * Every action has ONE entry in the night order. Granularity: an action is everything a character does at one point
 * of the night, however many steps that takes (peek, then decide; swap, then look); it is never split. A character has
 * a second action only where part of its night is a different thing in time: a GROUP action it takes part in, plus
 * its own. Two shapes of sharing:
 *  - a GROUP action (`group: true`): one entry performed together by every character that references it, whatever
 *    their role (the pack's awakening; the allies learning the Werewolves; the brood's gathering). It is one thing, not a stack, and cannot be unpacked;
 *  - a STACK: the copies of an ordinary action held by several copies of one card in the deck (two Sages).
 *    By default they are one entry that moves as a unit; the host may unpack it into one entry per copy.
 *
 * Whether an action is READ-ONLY (it only reveals information) or MUTATING (it changes what later actions or the
 * result depend on) is derived from its effects (`isMutating`). The copies of a read-only stack have no order; the
 * copies of a mutating stack act in an order fixed at the deal.
 *
 * This file imports only types: shared/roles.ts builds each character's script from it.
 */
import type { Effect, Ref, RoleId, StepDef } from "./roles";

export type ActionId = string;

/** The stretches of the night, in order. An action's phase is the first reason it sits where it does. */
export const NIGHT_PHASES = [
  { id: "copy", name: "Copies", why: "Copiers take their role before anything else, live, while everyone plans: the copied card's action then runs right after that card's entry." },
  { id: "opening", name: "Gathering and disguises", why: "Teams recognise each other and every disguise or distortion is cast, so that every later look can meet it." },
  { id: "look", name: "Looks", why: "Cards are read where they were dealt, before anything is stolen or swapped." },
  { id: "move", name: "Steals and swaps", why: "Cards change hands after the looks, so a look reports the deal and a thief can still surprise it." },
  { id: "aftermath", name: "After the moves", why: "Reads that want the table as the movers left it." },
  { id: "late", name: "Late movers", why: "A last move after the others, so that almost nothing can answer it." },
  { id: "last", name: "Last word", why: "Whoever must see or use the night as it finally stands: the watch, the overheard copy, the bite." },
] as const;
export type PhaseId = (typeof NIGHT_PHASES)[number]["id"];
export const phaseRank = (p: PhaseId) => NIGHT_PHASES.findIndex(x => x.id === p);

/**
 * A constraint against one other named action. `warn`: an order that breaks it still plays, and the host is shown
 * `why` (the consequence). `block`: the engine could not carry the night out in that order, so the order is refused.
 */
export interface OrderLink { action: ActionId; level: "warn" | "block"; why: string }

export interface NightAction {
  id: ActionId;
  /** A few words for the timetable and the order list: "Read a card". */
  name: string;
  /** What happens, for every player (the order list is public): never who does it at this table. */
  description: string;
  /** The script: what each performer decides and what then happens. */
  steps: StepDef[];
  /** The stretch of the night it belongs to (a rider's is that of the turn it is performed in). */
  phase: PhaseId;
  /** The action this one mirrors: the same script for another character, with an entry of its own. */
  mirrors?: ActionId;
  /** This action is meant to come after these. */
  after?: OrderLink[];
  /** This action is meant to come before these. */
  before?: OrderLink[];
  /** One entry performed together by all the characters that reference it; never a stack (see the head of this file). */
  group?: true;
}

const look = (targets: Ref[] | "picks", reveal: "role" | "team" = "role"): Effect => ({ kind: "look", targets, reveal });
/** The lone wolf's step. */
const scent: StepDef = { id: "scent", title: "Alone: scent a player", onlyIfAlone: "pack", optional: true, skipLabel: "Don't scent", pick: { pools: ["others"], count: 1 }, effects: [look("picks", "team")] };

/**
 * Every night action, declared in its default order within each phase: the declaration order is the documented
 * tie-break of the derived default (shared/nightOrder.ts), so moving a line here moves it in the night only within its
 * phase, and never against a declared constraint.
 */
const DECLARED: NightAction[] = [
  // ── copy: before everything; made live during planning ──
  {
    id: "glean", name: "Glean a role", phase: "copy",
    description: "Looks at one centre card and becomes a copy of it for the rest of the game.",
    steps: [{ id: "glean", title: "Take a role from the centre", pick: { pools: ["center"], count: 1 }, effects: [look("picks"), { kind: "adopt" }] }],
  },
  {
    id: "echo", name: "Echo a role", phase: "copy",
    description: "Looks at another player's card and becomes a copy of it for the rest of the game.",
    steps: [{ id: "echo", title: "Take a role from a player", pick: { pools: ["others"], count: 1 }, effects: [look("picks"), { kind: "adopt" }] }],
  },

  // ── opening: teams gather, and disguises and distortions are cast before any look ──
  {
    id: "brood", name: "The brood gathers", phase: "opening", group: true,
    description: "The Pyre's Kindlers wake together: each learns where the Phoenix was dealt and who the other Kindlers are.",
    steps: [{ id: "gather", title: "The brood gathers", effects: [{ kind: "learnSeats", tag: "phoenix", label: "The Phoenix (as dealt)" }, { kind: "learnSeats", tag: "kindler", label: "Fellow Kindlers" }] }],
  },
  {
    id: "kin", name: "Know your kin", phase: "opening",
    description: "Only under the \"Phoenix knows its kin\" rule: the Phoenix learns the Kindlers' seats.",
    steps: [{ id: "kin", title: "Know your kin", ifRule: "phoenixKnowsKindlers", effects: [{ kind: "learnSeats", tag: "kindler", label: "Your Kindlers" }] }],
  },
  {
    id: "lure", name: "Dress a card for the pyre", phase: "opening",
    description: "Makes one card show a chosen role to every look until dawn.",
    steps: [
      { id: "follow", title: "Follow the ember", ifRule: "lureAfterEmber", effects: [{ kind: "followSwaps", step: "carry", label: "Seats the ember swapped" }] },
      { id: "lure", title: "Dress a card for the pyre", names: "deck", pick: { pools: ["self", "others", "center"], count: 1 }, effects: [{ kind: "distort", target: "card", value: "chosen" }] },
    ],
  },
  {
    id: "brand", name: "Brand a card", phase: "opening",
    description: "Makes one card look like a Werewolf until dawn.",
    steps: [{ id: "brand", title: "Brand a card as a Werewolf", pick: { pools: ["self", "others", "center"], count: 1 }, effects: [{ kind: "distort", target: "card", value: "werewolf" }] }],
  },
  {
    id: "stoke", name: "Stoke the fire", phase: "opening",
    description: "Must swap another player's card with a Phoenix from the centre, if one lies there. That player is not told.",
    steps: [{ id: "stoke", title: "Give a player the centre's Phoenix", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "swapIn", with: { pick: 0 }, role: "phoenix" }] }],
  },
  {
    id: "carry", name: "Carry the ember", phase: "opening",
    description: "Must blindly swap two other players' cards.",
    steps: [{ id: "carry", title: "Carry the ember", pick: { pools: ["others"], count: 2 }, effects: [{ kind: "swap", a: { pick: 0 }, b: { pick: 1 } }] }],
  },
  {
    /** R2: the pack wakes once, together: every pack card sees the other pack seats and the census of the centre. */
    id: "pack", name: "The pack wakes", phase: "opening", group: true,
    description: "Every card of the pack (the Werewolves and the cards that wake with them) learns which other players were dealt pack cards and, under the Den Census rule, which roles lie in the centre.",
    steps: [{ id: "pack", title: "Meet the pack", effects: [{ kind: "learnSeats", tag: "pack", label: "The pack" }, { kind: "census" }] }],
  },
  {
    /** The Werewolves' allies learn who they serve. One-way: nothing tells the Werewolves who their allies are. */
    id: "allies", name: "The allies learn the Werewolves", phase: "opening", group: true,
    description: "Every wolf ally that is not in the pack learns which players were dealt Werewolf cards. The Werewolves are not told who their allies are.",
    steps: [{ id: "allies", title: "Learn the Werewolves", effects: [{ kind: "learnSeats", tag: "wolf", label: "The Werewolves (as dealt)" }] }],
  },
  {
    id: "yoke", name: "The yokemates meet", phase: "opening", group: true,
    description: "Every Yokemate learns which other players were dealt one.",
    steps: [{ id: "yoke", title: "Meet your yokemates", effects: [{ kind: "learnSeats", tag: "yoke", label: "Fellow Yokemates" }] }],
  },
  {
    id: "scent", name: "The lone wolf's scent", phase: "opening",
    description: "A pack card with no other pack card at the table may learn which team one player's card is on.",
    steps: [scent],
  },
  {
    id: "glamour", name: "Cast a glamour", phase: "opening",
    description: "Disguises one card as a chosen role: every look at it shows that role until dawn, wherever the card moves.",
    steps: [{ id: "glamour", title: "Cast a glamour", names: "deck", pick: { pools: ["self", "others", "center"], count: 1 }, effects: [{ kind: "distort", target: "card", value: "chosen" }] }],
  },
  {
    id: "wisp", name: "Lead a look astray", phase: "opening",
    description: "Makes one card show a random wrong role to every look until dawn.",
    steps: [{ id: "wisp", title: "Lead a look astray", pick: { pools: ["self", "others", "center"], count: 1 }, effects: [{ kind: "distort", target: "card", value: "random" }] }],
  },
  {
    id: "track", name: "Pick up a trail", phase: "opening",
    description: "Is told the seat of one player dealt a scout (a Centaur-team card that learns something at night), and which card it was.",
    steps: [{ id: "track", title: "Pick up a trail", effects: [{ kind: "learnSeats", tag: "scout", label: "A scout", limit: 1, named: true }] }],
  },
  {
    id: "veil", name: "Veil a player's eyes", phase: "opening",
    description: "Makes every centre card one player looks at tonight show a chosen role.",
    steps: [{ id: "veil", title: "Veil a player's eyes", names: "deck", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "distort", target: "viewer", value: "chosen" }] }],
  },
  {
    id: "fog", name: "Fog a player's eyes", phase: "opening",
    description: "Makes every centre card one player looks at tonight show a random wrong role.",
    steps: [{ id: "fog", title: "Fog a player's eyes", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "distort", target: "viewer", value: "random" }] }],
  },
  {
    id: "mirage", name: "Cast a mirage", phase: "opening",
    description: "Disguises a card that is not the caster's own as a chosen role until dawn.",
    steps: [{ id: "mirage", title: "Cast a mirage", names: "deck", pick: { pools: ["others", "center"], count: 1 }, effects: [{ kind: "distort", target: "card", value: "chosen" }] }],
  },
  {
    id: "sire", name: "Sire a Werewolf", phase: "opening",
    description: "Must swap another player's card with a Werewolf card from the centre. That player is not told.",
    steps: [scent, { id: "sire", title: "Give a player the centre's Werewolf card", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "swapIn", with: { pick: 0 }, role: "werewolf" }] }],
  },

  // ── look: cards are read where they were dealt ──
  {
    id: "egg", name: "Lay the egg", phase: "look",
    description: "Looks at one player's card, then lays an egg on a player; everyone sees the egg at dawn.",
    steps: [
      { id: "peek", title: "Look at a player's card", pick: { pools: ["others"], count: 1 }, effects: [look("picks")] },
      { id: "egg", title: "Lay your egg on a player", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "mark", target: { pick: 0 }, public: true, label: "The egg" }] },
    ],
  },
  {
    id: "read", name: "Read a card", phase: "look",
    description: "Looks at one other player's card.",
    steps: [{ id: "read", title: "Read a player's card", pick: { pools: ["others"], count: 1 }, effects: [look("picks")] }],
  },
  {
    id: "pry", name: "Pry into a card", phase: "look",
    description: "May look at one other player's card.",
    steps: [scent, { id: "pry", title: "Look at a player's card?", optional: true, doLabel: "Look", skipLabel: "Don't look", pick: { pools: ["others"], count: 1 }, effects: [look("picks")] }],
  },
  {
    id: "stargaze", name: "Read the stars", phase: "look",
    description: "Looks at one other player's card, or at two centre cards.",
    steps: [
      { id: "player", title: "Look at a player's card", optional: true, doLabel: "Look", skipLabel: "Look at two centre cards instead", pick: { pools: ["others"], count: 1 }, effects: [look("picks")] },
      { id: "centre", title: "Or look at two centre cards", insteadOf: "player", pick: { pools: ["center"], count: 2 }, effects: [look("picks")] },
    ],
  },
  {
    id: "apprentice", name: "Read in the Sage's place", phase: "look",
    description: "Learns whether a player was dealt a Sage; if none was, looks at one other player's card.",
    after: [{ action: "read", level: "warn", why: "The Apprentice Sage wakes right after the Sage: placed elsewhere, its read no longer stands in for the Sage's, and a claim of either can be told apart by timing." }],
    steps: [
      { id: "sense", title: "Learn whether a Sage was dealt", effects: [{ kind: "learnDealt", role: "sage" }] },
      { id: "read", title: "Read a player's card", ifNotDealt: "sage", pick: { pools: ["others"], count: 1 }, effects: [look("picks")] },
    ],
  },
  {
    id: "turn", name: "Look for a side", phase: "look",
    description: "Looks at up to two other players' cards, one at a time; at the first that is not on the Centaur team, becomes a passive copy of it and stops.",
    steps: [
      { id: "look1", title: "Look at a player's card", pick: { pools: ["others"], count: 1 }, effects: [look("picks"), { kind: "convert" }] },
      { id: "look2", title: "Look at a second card?", unlessCopied: true, optional: true, doLabel: "Look", skipLabel: "Stop here", pick: { pools: ["others"], count: 1 }, effects: [look("picks"), { kind: "convert" }] },
    ],
  },
  {
    id: "compare", name: "Weigh two players", phase: "look",
    description: "Chooses two other players and learns whether their cards look to be on the same team.",
    steps: [{ id: "compare", title: "Compare two players' teams", pick: { pools: ["others"], count: 2 }, effects: [{ kind: "compare" }] }],
  },
  {
    id: "attest", name: "Read two cards", phase: "look",
    description: "Looks at two other players' cards. A sealed report by day comes from this look.",
    steps: [{ id: "read", title: "Read two players' cards", pick: { pools: ["others"], count: 2 }, effects: [look("picks")] }],
  },
  {
    id: "glance", name: "Look at the centre", phase: "look",
    description: "Looks at one centre card.",
    steps: [{ id: "glance", title: "Look at a centre card", pick: { pools: ["center"], count: 1 }, effects: [look("picks")] }],
  },
  {
    id: "proclaim", name: "Proclaim", phase: "look",
    description: "Chooses two centre cards: at dawn everyone is shown that at least one of them is a certain role.",
    steps: [{ id: "proclaim", title: "Proclaim two centre cards", pick: { pools: ["center"], count: 2 }, effects: [{ kind: "announce" }] }],
  },
  {
    id: "forge", name: "Forge a proclamation", phase: "look",
    description: "Sees what has been proclaimed tonight, then adds a forged proclamation that looks exactly the same.",
    after: [{ action: "proclaim", level: "warn", why: "The forger sees the proclamations made so far before forging its own. Placed before \"Proclaim\", it would see none, and could not shape its forgery around the real one." }],
    steps: [
      { id: "witness", title: "See the Herald's proclamation", effects: [{ kind: "witness", by: "herald" }] },
      { id: "forge", title: "Forge a proclamation", names: "deck", pick: { pools: ["center"], count: 2 }, effects: [{ kind: "forge", as: "herald" }] },
    ],
  },

  // ── move: steals and swaps, after the looks ──
  {
    id: "poach", name: "Poach a card", phase: "move",
    description: "Must swap cards with a player, then looks at the card taken.",
    steps: [{ id: "poach", title: "Swap with a player", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "swap", a: "self", b: { pick: 0 } }, look(["self"])] }],
  },
  {
    id: "rustle", name: "Peek and trade", phase: "move",
    description: "Looks at one other player's card, then may trade cards with them.",
    steps: [
      { id: "peek", title: "Peek at a player's card", pick: { pools: ["others"], count: 1 }, effects: [look("picks")] },
      { id: "trade", title: "Trade cards with them?", optional: true, doLabel: "Trade", skipLabel: "Keep mine", effects: [{ kind: "swap", a: "self", b: { from: "peek", pick: 0 } }] },
    ],
  },
  {
    id: "steal", name: "Cut a purse", phase: "move",
    description: "May swap cards with a player, then looks at the card taken.",
    steps: [{ id: "steal", title: "Swap with a player?", optional: true, doLabel: "Swap", skipLabel: "Keep my card", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "swap", a: "self", b: { pick: 0 } }, look(["self"])] }],
  },
  {
    id: "lift", name: "Pick a pocket", phase: "move",
    description: "Must swap cards with a player, blind.",
    steps: [{ id: "lift", title: "Swap blind with a player", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "swap", a: "self", b: { pick: 0 } }] }],
  },
  {
    id: "jostle", name: "Jostle a neighbour", phase: "move",
    description: "Must swap cards with a neighbour, blind.",
    steps: [{ id: "jostle", title: "Swap blind with a neighbour", pick: { pools: ["ccw", "cw"], count: 1 }, effects: [{ kind: "swap", a: "self", b: { pick: 0 } }] }],
  },
  {
    id: "drift", name: "Drift to the centre", phase: "move",
    description: "Must swap its card with a centre card, then looks at the card taken.",
    steps: [{ id: "drift", title: "Swap with a centre card", pick: { pools: ["center"], count: 1 }, effects: [{ kind: "swap", a: "self", b: { pick: 0 } }, look(["self"])] }],
  },
  {
    id: "wander", name: "Wander off", phase: "move",
    description: "Must swap cards with a centre card, blind.",
    steps: [{ id: "wander", title: "Swap blind with a centre card", pick: { pools: ["center"], count: 1 }, effects: [{ kind: "swap", a: "self", b: { pick: 0 } }] }],
  },
  {
    id: "shoe", name: "Shoe a horse", phase: "move",
    description: "Looks at one centre card, then may give it to itself or to the next seat clockwise.",
    steps: [
      { id: "peek", title: "Peek at a centre card", pick: { pools: ["center"], count: 1 }, effects: [look("picks")] },
      { id: "shoe", title: "Give that card to…", optional: true, skipLabel: "Nobody", pick: { pools: ["self", "cw"], count: 1 }, effects: [{ kind: "swap", a: { from: "peek", pick: 0 }, b: { pick: 0 } }] },
    ],
  },
  {
    id: "stable", name: "Stable a horse", phase: "move",
    description: "May look at a centre card; if it does, must swap it with any player's card.",
    steps: [
      { id: "peek", title: "Peek at a centre card?", optional: true, doLabel: "Look", skipLabel: "Don't look", pick: { pools: ["center"], count: 1 }, effects: [look("picks")] },
      { id: "stable", title: "Give that card to…", onlyAfter: "peek", pick: { pools: ["self", "others"], count: 1 }, effects: [{ kind: "swap", a: { from: "peek", pick: 0 }, b: { pick: 0 } }] },
    ],
  },
  {
    id: "wrangle", name: "Wrangle two cards", phase: "move",
    description: "May swap two other players' cards, seeing neither.",
    steps: [{ id: "wrangle", title: "Swap two players' cards, blind?", optional: true, doLabel: "Swap", skipLabel: "Leave them be", pick: { pools: ["others"], count: 2 }, effects: [{ kind: "swap", a: { pick: 0 }, b: { pick: 1 } }] }],
  },
  {
    id: "bolt", name: "Bolt through the herd", phase: "move",
    description: "May swap any two players' cards, its own included, seeing neither.",
    steps: [{ id: "bolt", title: "Swap any two players' cards, blind", optional: true, doLabel: "Swap", skipLabel: "Leave them be", pick: { pools: ["self", "others"], count: 2 }, effects: [{ kind: "swap", a: { pick: 0 }, b: { pick: 1 } }] }],
  },
  {
    id: "matchmake", name: "Make a match", phase: "move",
    description: "Looks at one other player's card, then may swap it with a third player's card, seeing that one not at all.",
    steps: [
      { id: "eye", title: "Look at a player's card", pick: { pools: ["others"], count: 1 }, effects: [look("picks")] },
      { id: "match", title: "Swap it with another player's card?", optional: true, doLabel: "Swap", skipLabel: "Leave it", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "swap", a: { from: "eye", pick: 0 }, b: { pick: 0 } }] },
    ],
  },
  {
    id: "stampede", name: "Stampede", phase: "move",
    description: "Moves three cards one place along, seeing none of them.",
    steps: [{ id: "stampede", title: "Stampede three cards", pick: { pools: ["others", "center"], count: 3 }, effects: [{ kind: "rotate" }] }],
  },

  // ── aftermath: reads that want the cards as the movers left them ──
  {
    id: "count", name: "Count the strays", phase: "aftermath",
    description: "Learns how many Werewolf cards lie in the centre at that moment.",
    steps: [{ id: "tally", title: "Count the strays", effects: [{ kind: "count", zone: "center", tag: "wolf", label: "Werewolf cards in the centre" }] }],
  },
  {
    id: "den", name: "Keep the den", phase: "aftermath",
    description: "Looks at the cards of the players who, by now, believe they are Werewolves.",
    steps: [{ id: "den", title: "Keep the den", effects: [{ kind: "lookBelievers", tag: "wolf", label: "Players who believe they are Werewolves" }] }],
  },
  {
    id: "bond", name: "Bond to a player", phase: "aftermath",
    description: "Looks at one player's card and bonds to that seat.",
    steps: [{ id: "bond", title: "Bond to a player", pick: { pools: ["others"], count: 1 }, effects: [look("picks"), { kind: "mark", target: { pick: 0 }, public: false, label: "Your bond" }] }],
  },

  // ── late: one more move, after the others ──
  {
    id: "lateswap", name: "Arrive late", phase: "late",
    description: "Must swap cards with a player, blind, after the other movers.",
    steps: [{ id: "swap", title: "Swap blind with a player", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "swap", a: "self", b: { pick: 0 } }] }],
  },

  // ── last word: what must see or use the night as it finally stands ──
  {
    id: "watch", name: "Check the watch", phase: "last",
    description: "Learns whether its own card and each neighbour's card has been moved tonight.",
    steps: [{ id: "watch", title: "Check the watch", effects: [{ kind: "learnMoved", scope: "selfAndNeighbours" }] }],
  },
  {
    id: "picket", name: "Count what moved", phase: "last",
    description: "Learns how many cards moved tonight among its own and its neighbours'.",
    steps: [{ id: "picket", title: "Count what moved", effects: [{ kind: "learnMoved", scope: "selfAndNeighbours", count: true }] }],
  },
  {
    id: "listen", name: "Overhear a role", phase: "last",
    description: "Names a role and gets a copy of everything its holder has learned tonight.",
    steps: [{ id: "listen", title: "Name a role to overhear", names: "nightNonPack", effects: [{ kind: "overhear" }] }],
  },
  {
    id: "bite", name: "Bite", phase: "last",
    description: "Looks at one player's true card, then may bite them: at dawn they join the Werewolf team.",
    steps: [
      { id: "sniff", title: "Look at a player's true card", pick: { pools: ["others"], count: 1 }, effects: [look("picks")] },
      { id: "bite", title: "Bite them?", optional: true, doLabel: "Bite", skipLabel: "Let them be", effects: [{ kind: "bite", target: { from: "sniff", pick: 0 } }] },
    ],
  },
  {
    id: "flank", name: "Count the flanks", phase: "last",
    description: "Learns how many of its two neighbours are on the Werewolf team at that moment (bitten players included).",
    after: [
      { action: "bite", level: "warn", why: "The count is of the team each neighbour plays for when it wakes: placed before the bite, a neighbour bitten later is not counted." },
    ],
    steps: [{ id: "flank", title: "Count the Werewolf team beside you", effects: [{ kind: "countNeighbours", team: "werewolf", label: "Neighbours on the Werewolf team" }] }],
  },
  {
    id: "wake", name: "Start awake", phase: "last",
    description: "Looks at its own card as it lies at the end of the night.",
    steps: [{ id: "wake", title: "Look at your own card", effects: [look(["self"])] }],
  },
  {
    id: "tend", name: "Tend to the seers", phase: "last",
    description: "Looks at the card, as it lies at the end of the night, of every player dealt a Stargazer, a Sage, an Apprentice Sage or a Foal.",
    steps: [{ id: "tend", title: "Look at the seers' cards", effects: [{ kind: "lookDealt", roles: ["stargazer", "sage", "apprentice", "centaur"], label: "Players dealt a seer" }] }],
  },
  {
    id: "unmask", name: "Hold up a torch", phase: "last",
    description: "May look at one other player's card; if it shows a Centaur-team card, everyone is shown it at dawn.",
    steps: [{ id: "unmask", title: "Look at a player's card?", optional: true, doLabel: "Look", skipLabel: "Don't look", pick: { pools: ["others"], count: 1 }, effects: [look("picks"), { kind: "reveal" }] }],
  },
  {
    id: "dew", name: "Read the dew", phase: "last",
    description: "Learns which players looked at or moved a card tonight.",
    after: (["wake", "tend", "unmask"] as const).map(action => ({ action, level: "warn" as const, why: "The Dewreader learns only of what has already happened: placed before another action, it would miss whoever performs it." })),
    steps: [{ id: "dew", title: "Read the dew", effects: [{ kind: "learnActive", label: "Players who looked at or moved a card" }] }],
  },
  {
    id: "preen", name: "Count the glances", phase: "last",
    description: "Learns how many other players looked tonight at the card in front of it.",
    after: (["bite", "wake", "tend", "unmask"] as const).map(action => ({ action, level: "warn" as const, why: "The Show Pony counts only looks already made: placed before another look, it would miss that one." })),
    steps: [{ id: "preen", title: "Count the glances", effects: [{ kind: "countLookers", label: "Players who looked at your card" }] }],
  },
];

/**
 * Mirrors: characters that do exactly what another one does. Each has an action of its own, `<action>-<character>`, a
 * copy of the original's declared right after it, so by default the two stand side by side in the night, and a table can
 * move them apart. A constraint that names the original holds for its mirrors too.
 */
const MIRRORS: Record<ActionId, { role: RoleId; name: string }[]> = {
  scent: [{ role: "palefoal", name: "Pale Foal" }, { role: "stalkinghorse", name: "Stalking Horse" }],
  read: [{ role: "moonsage", name: "Moonsage" }, { role: "hollowsage", name: "Hollow Sage" }],
  glance: [{ role: "duncentaur", name: "Dun Foal" }, { role: "firefly", name: "Firefly" }, { role: "gadfly", name: "Gadfly" }],
  proclaim: [{ role: "paleherald", name: "Pale Herald" }],
  rustle: [{ role: "duskrustler", name: "Dusk Rustler" }],
  wrangle: [{ role: "horsethief", name: "Horse Thief" }],
  stampede: [{ role: "drover", name: "Drover" }],
  count: [{ role: "strayherder", name: "Stray Herder" }, { role: "greyherder", name: "Grey Herder" }],
  flank: [{ role: "strayoutrider", name: "Stray Outrider" }],
};
/** The id of the action with which a character mirrors another's. */
export const mirrorOf = (action: ActionId, role: RoleId): ActionId => `${action}-${role}`;
const alsoMirrors = (links?: OrderLink[]) => links?.flatMap(l => [l, ...(MIRRORS[l.action] ?? []).map(m => ({ ...l, action: mirrorOf(l.action, m.role) }))]);
export const NIGHT_ACTIONS: NightAction[] = DECLARED.flatMap(a => {
  const linked = { ...a, ...(a.after ? { after: alsoMirrors(a.after) } : {}), ...(a.before ? { before: alsoMirrors(a.before) } : {}) };
  return [linked, ...(MIRRORS[a.id] ?? []).map(m => ({ ...linked, id: mirrorOf(a.id, m.role), name: `${a.name} (${m.name})`, mirrors: a.id }))];
});
export const NIGHT_ACTION: Record<ActionId, NightAction> = Object.fromEntries(NIGHT_ACTIONS.map(a => [a.id, a]));
export const actionName = (id: ActionId) => NIGHT_ACTION[id]?.name ?? id;
/** Every action, in declaration order: each has one entry in the night order. */
export const TURN_ACTIONS = NIGHT_ACTIONS;

/** The effects that change what later actions or the result depend on, or that others come to see. */
const MUTATING: Effect["kind"][] = ["swap", "swapIn", "rotate", "distort", "bite", "mark", "adopt", "convert", "announce", "forge", "reveal"];
/**
 * Whether an action changes the game (a swap, a disguise, a bite, a mark, a copy, a proclamation) or only reveals
 * information to its performer (looks, counts, recognition). Derived from its effects, never hand-labelled.
 */
export const isMutating = (a: NightAction): boolean => a.steps.some(s => s.effects.some(e => MUTATING.includes(e.kind)));
/** A copy action: one whose script makes its performer a copy of a card. All of them belong to the copy phase. */
export const isCopy = (a: NightAction): boolean => a.steps.some(s => s.effects.some(e => e.kind === "adopt"));

/** What a script asks of its performer. automatic: nothing to decide. optional: every decision may be declined. conditional: some step happens only under a table rule, when the performer is alone, or when a role was not dealt. */
export function actionTraits(a: NightAction): { automatic: boolean; optional: boolean; conditional: boolean } {
  const deciding = a.steps.filter(s => s.pick || s.optional || s.names);
  return { automatic: !deciding.length, optional: deciding.length > 0 && deciding.every(s => s.optional), conditional: a.steps.some(s => s.onlyIfAlone || s.ifRule || s.ifNotDealt || s.unlessCopied || s.insteadOf || s.onlyAfter) };
}
