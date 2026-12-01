/**
 * Night actions: what happens at night, as entities of their own, separate from the characters that perform them.
 *
 * A night action has an id, a name, a player-facing description and a script of steps built from the effect primitives
 * of shared/roles.ts. A character REFERENCES the actions it performs (`RoleDef.night`, in the order it performs them):
 * none, one or several, and several characters may reference the same one (the Sage and its shadow twins all perform
 * `read`; every pack card performs `pack`). Nothing here names a character: who performs an action is read from the
 * roles, so the same action can be handed to a new card without touching this file.
 *
 * WHERE an action sits in the night is declared here too, as reasons rather than numbers:
 *  - a `phase` (NIGHT_PHASES, in order): the broad reason it sits where it does;
 *  - `after` / `before`: explicit constraints against other named actions, each with its consequence.
 * The default order is derived from these (shared/nightOrder.ts): a stable topological sort, ties broken by phase and
 * then by the order of declaration in NIGHT_ACTIONS below. A table may replace it with its own order (a room setting).
 *
 * Most actions have a TURN of their own in that order. An action with `rides` has none:
 *  - `rides: true`: it is performed in the performer's own turn, next to its other actions, in the order the character
 *    lists them (the pack meets as each pack card wakes; a Lure dresses a card inside the brood's turn);
 *  - `rides: <action id>`: it is performed in that action's turn (the Phoenix's `kin`, in the brood's turn).
 * Riders are how several characters act together in ONE public turn while doing different things, so the timetable
 * never tells them apart.
 *
 * This file imports only types: shared/roles.ts builds each character's script from it.
 */
import type { Effect, Ref, StepDef } from "./roles";

export type ActionId = string;

/** The stretches of the night, in order. An action's phase is the first reason it sits where it does. */
export const NIGHT_PHASES = [
  { id: "copy", name: "Copies", why: "Copiers take their role before anything else, so that they can perform it in that role's own turn." },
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
  /** This action is meant to come after these. */
  after?: OrderLink[];
  /** This action is meant to come before these. */
  before?: OrderLink[];
  /** It has no turn of its own (see the head of this file). */
  rides?: true | ActionId;
}

const look = (targets: Ref[] | "picks", reveal: "role" | "team" = "role"): Effect => ({ kind: "look", targets, reveal });
/** The lone wolf's step, taken by the two pack cards with nothing else to do at night. */
const scent: StepDef = { id: "scent", title: "Alone: scent a player", onlyIfAlone: "pack", optional: true, skipLabel: "Don't scent", pick: { pools: ["others"], count: 1 }, effects: [look("picks", "team")] };

/**
 * Every night action. Turn actions are declared in their default order within each phase: the declaration order is the
 * documented tie-break of the derived default (shared/nightOrder.ts), so moving a line here moves it in the night only
 * within its phase, and never against a declared constraint.
 */
export const NIGHT_ACTIONS: NightAction[] = [
  // ── copy: before everything, so the copy can be performed in its own turn ──
  {
    id: "glean", name: "Glean a role", phase: "copy",
    description: "Looks at one centre card and becomes a copy of it for the rest of the game.",
    steps: [{ id: "glean", title: "Take a role from the centre", pick: { pools: ["center"], count: 1 }, effects: [look("picks"), { kind: "adopt" }] }],
  },
  {
    id: "echo", name: "Echo a role", phase: "copy",
    description: "Looks at another player's card and becomes a copy of it for the rest of the game.",
    after: [{ action: "glean", level: "warn", why: "An Echo that copies a Gleaner's card takes what the Gleaner has become. Before the Gleaner has copied there is nothing to take, so that Echo would be left with no night action." }],
    steps: [{ id: "echo", title: "Take a role from a player", pick: { pools: ["others"], count: 1 }, effects: [look("picks"), { kind: "adopt" }] }],
  },

  // ── opening: teams gather, and disguises and distortions are cast before any look ──
  {
    id: "brood", name: "The brood gathers", phase: "opening",
    description: "The Pyre's cards wake together. Kindlers learn where the Phoenix was dealt and who their fellows are; whatever else a Kindler kind does happens inside this same turn, so the timetable never tells the kinds apart.",
    steps: [{ id: "gather", title: "The brood gathers", effects: [{ kind: "learnSeats", tag: "phoenix", label: "The Phoenix (as dealt)" }, { kind: "learnSeats", tag: "kindler", label: "Fellow Kindlers" }] }],
  },
  {
    id: "wolves", name: "The Werewolves wake", phase: "opening",
    description: "The Werewolves meet the pack. A Werewolf with no pack beside it may scent one player's team.",
    steps: [scent],
  },
  {
    id: "stalk", name: "The Stalking Horse wakes", phase: "opening",
    description: "The Stalking Horse meets the pack. With no pack beside it, it may scent one player's team.",
    steps: [scent],
  },
  {
    id: "glamour", name: "Cast a glamour", phase: "opening",
    description: "Disguises one card as a chosen role: every look at it shows that role until dawn, wherever the card moves.",
    steps: [{ id: "glamour", title: "Cast a glamour", names: "deck", pick: { pools: ["self", "others", "center"], count: 1 }, effects: [{ kind: "distort", target: "card", value: "chosen" }] }],
  },
  {
    id: "moonrise", name: "The Moon-Thief wakes", phase: "opening",
    description: "The Moon-Thief meets the pack. It does nothing else at night.",
    steps: [],
  },
  {
    id: "wisp", name: "Lead a look astray", phase: "opening",
    description: "Makes one card show a random wrong role to every look until dawn.",
    steps: [{ id: "wisp", title: "Lead a look astray", pick: { pools: ["self", "others", "center"], count: 1 }, effects: [{ kind: "distort", target: "card", value: "random" }] }],
  },
  {
    id: "track", name: "Pick up a trail", phase: "opening",
    description: "Is told the seat of one player dealt an information role.",
    steps: [{ id: "track", title: "Pick up a trail", effects: [{ kind: "learnSeats", tag: "seer", label: "An information role", limit: 1 }] }],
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
    id: "whisper", name: "Hear a name", phase: "opening",
    description: "Is told the seat of one player dealt a Werewolf card.",
    steps: [{ id: "whisper", title: "Hear a name", effects: [{ kind: "learnSeats", tag: "wolf", label: "A Werewolf", limit: 1 }] }],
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
    description: "Must swap cards with a player, then looks at the card taken.",
    steps: [{ id: "steal", title: "Swap with a player", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "swap", a: "self", b: { pick: 0 } }, look(["self"])] }],
  },
  {
    id: "lift", name: "Pick a pocket", phase: "move",
    description: "Must swap cards with a player, blind.",
    steps: [{ id: "lift", title: "Swap blind with a player", pick: { pools: ["others"], count: 1 }, effects: [{ kind: "swap", a: "self", b: { pick: 0 } }] }],
  },
  {
    id: "drift", name: "Drift to the centre", phase: "move",
    description: "Must swap its card with a centre card, then looks at the card taken.",
    steps: [{ id: "drift", title: "Swap with a centre card", pick: { pools: ["center"], count: 1 }, effects: [{ kind: "swap", a: "self", b: { pick: 0 } }, look(["self"])] }],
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

  // ── riders: no turn of their own ──
  {
    /** R2: every pack card begins its own turn seeing the other pack seats and the census of the centre. */
    id: "pack", name: "Meet the pack", phase: "opening", rides: true,
    description: "Learns which other players were dealt cards of the pack and, under the Den Census rule, which roles lie in the centre. Each pack card does this as it wakes for its own turn.",
    steps: [{ id: "pack", title: "Meet the pack", effects: [{ kind: "learnSeats", tag: "pack", label: "The pack" }, { kind: "census" }] }],
  },
  {
    id: "kin", name: "Know your kin", phase: "opening", rides: "brood",
    description: "Only under the \"Phoenix knows its kin\" rule: the Phoenix learns the Kindlers' seats, inside the brood's turn.",
    steps: [{ id: "kin", title: "Know your kin", ifRule: "phoenixKnowsKindlers", effects: [{ kind: "learnSeats", tag: "kindler", label: "Your Kindlers" }] }],
  },
  {
    id: "lure", name: "Dress a card for the pyre", phase: "opening", rides: true,
    description: "Makes one card show a chosen role to every look until dawn, inside the brood's turn.",
    steps: [{ id: "lure", title: "Dress a card for the pyre", names: "deck", pick: { pools: ["self", "others", "center"], count: 1 }, effects: [{ kind: "distort", target: "card", value: "chosen" }] }],
  },
  {
    id: "carry", name: "Carry the ember", phase: "opening", rides: true,
    description: "Must blindly swap two other players' cards, inside the brood's turn.",
    steps: [{ id: "carry", title: "Carry the ember", pick: { pools: ["others"], count: 2 }, effects: [{ kind: "swap", a: { pick: 0 }, b: { pick: 1 } }] }],
  },
];

export const NIGHT_ACTION: Record<ActionId, NightAction> = Object.fromEntries(NIGHT_ACTIONS.map(a => [a.id, a]));
export const actionName = (id: ActionId) => NIGHT_ACTION[id]?.name ?? id;
/** The actions with a turn of their own, in declaration order. */
export const TURN_ACTIONS = NIGHT_ACTIONS.filter(a => a.rides === undefined);

/** What a script asks of its performer. automatic: nothing to decide. optional: every decision may be declined. conditional: some step happens only under a table rule or when the performer is alone. */
export function actionTraits(a: NightAction): { automatic: boolean; optional: boolean; conditional: boolean } {
  const deciding = a.steps.filter(s => s.pick || s.optional || s.names);
  return { automatic: !deciding.length, optional: deciding.length > 0 && deciding.every(s => s.optional), conditional: a.steps.some(s => s.onlyIfAlone || s.ifRule) };
}
