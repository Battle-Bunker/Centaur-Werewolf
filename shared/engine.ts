/**
 * The pure game engine: no Convex, no React, no clock. The server (convex/) calls it inside mutations and the client
 * uses the same functions to show legal targets and plan coverage, so the two can never disagree.
 */
import { actsOnCard, aRole, LEARNING_EFFECTS, CENTER_MAX, CENTER_MIN, condSource, legalRoles, pickCount, ROLE, roleName, sameSlot, slotKey, type Effect, type Ref, type RoleDef, type RoleId, type Shape, type Slot, type StepDef, type Team } from "./roles";
import { DEFAULT_RULES, type Rules } from "./settings";
import { condHolds, condProblem, isVar, reuses, varProblem, varsFor, varValues, type Cond, type NightVar, type Target, type VarRef, type VarValue } from "./nightVars";
import { isCopy, isMutating, NIGHT_ACTION, type ActionId } from "./nightActions";
import { centreNeeds, meetsRequired, mixedCentreProblem, requiredCards, requirementsFit, type MustDeal } from "./mustDeal";
import { applyRuleOrder, entryAction, entryCopy, nightSchedule, stepTurns, turnKey, turnsInDeck, turnsOf, type Entry } from "./nightOrder";

export { turnKey, turnsOf };

export type Rng = () => number;

/** Draws from the platform's cryptographic generator (Node and Convex both provide it): independent of any seed. */
export const secureRng: Rng = () => {
  const a = new Uint32Array(2);
  crypto.getRandomValues(a);
  return (a[0] * 2 ** 21 + (a[1] >>> 11)) / 2 ** 53;
};
/** A small, good seeded generator (splitmix32), for fixed deals at play-test tables and for tests. */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x9e3779b9) >>> 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
    return ((z ^ (z >>> 16)) >>> 0) / 2 ** 32;
  };
}

// ───────────────────────────── plans ─────────────────────────────

/**
 * What an actor does at one step: pick targets (with a role, at a step that names one), name a role (at a step that
 * only names one), go ahead with a yes/no step, or decline an optional step. A target or a role may be a VARIABLE: what
 * the actor will have learned at an earlier step (shared/nightVars.ts).
 */
export type Decision = { kind: "pick"; targets: Target[]; role?: RoleId | VarRef; random?: RandomPick } | { kind: "name"; role: RoleId | VarRef } | { kind: "do" } | { kind: "skip" };
/**
 * A target RULE, for a night planned in advance: instead of fixed targets (`targets` is then empty), the step's targets
 * are drawn at random among its legal ones when the action resolves, leaving out, where possible, what `avoid` names.
 * known: the seats the actor has been told of tonight (the pack it met, its fellow Kindlers, a Werewolf whispered).
 * seen: the cards the actor has already looked at tonight. Any other
 * entry is a variable's id: the cards it holds. If too few targets are left, the avoided ones are used.
 */
export interface RandomPick { avoid: string[] }

/**
 * A queued decision for one step. `branches` are tried in order; the first that applies wins. A branch applies if
 * the card seen at the step this one depends on (see `condSource`) is one of its `roles` (if it names any) and every
 * condition of its `when` holds. `otherwise` covers everything else, so a plan with no branches is an unconditional
 * decision. A decision that uses a variable which turns out to hold nothing usable is passed over for the next that
 * applies; if none is left, just that part of it is drawn at random.
 */
export interface Branch { roles?: RoleId[]; when?: Cond[]; decision: Decision }
export interface StepPlan {
  branches: Branch[];
  otherwise?: Decision;
}
/** A decision with every variable replaced by a value. */
type Settled = Exclude<Decision, { kind: "pick" | "name" }> | { kind: "pick"; targets: Slot[]; role?: RoleId; random?: RandomPick } | { kind: "name"; role: RoleId };
export type Plan = Record<string, StepPlan>;

const NOTHING = (): VarValue => ({});
const applies = (b: Branch, seen: RoleId[] | undefined, value: (id: string) => VarValue) =>
  !!(b.roles?.length || b.when?.length) && (!b.roles?.length || b.roles.some(r => !!seen?.includes(r))) && (b.when ?? []).every(c => condHolds(c, value));

/** The decisions of a plan that apply, in the order they are tried. */
function applicable(plan: StepPlan | undefined, seen: RoleId[] | undefined, value: (id: string) => VarValue): { decision: Decision; branch: Branch | null }[] {
  if (!plan) return [];
  return [...plan.branches.filter(b => applies(b, seen, value)).map(b => ({ decision: b.decision, branch: b })), ...(plan.otherwise ? [{ decision: plan.otherwise, branch: null }] : [])];
}
export function resolvePlan(plan: StepPlan | undefined, seen: RoleId[] | undefined, value: (id: string) => VarValue = NOTHING): Decision | undefined {
  return applicable(plan, seen, value)[0]?.decision;
}

/** The roles a step's plan leaves undecided, out of the roles the actor could see. Empty: fully queued. */
export function uncovered(plan: StepPlan | undefined, outcomes: RoleId[]): RoleId[] {
  if (!plan) return outcomes;
  if (plan.otherwise) return [];
  const named = new Set(plan.branches.flatMap(b => (b.when?.length ? [] : b.roles ?? [])));
  return outcomes.filter(r => !named.has(r));
}

// ───────────────────────────── state ─────────────────────────────

/**
 * A proclamation, shown to everyone (at dawn, under that table rule): "at least one of these two centre cards is a
 * <role>", as the cards were at one moment of the night. Never a single card's identity (the evidence amendment): a
 * Forger publishes the same artefact, and a deck with a Herald must hold a Forger.
 */
export interface Shown {
  /** The two centre cards it names. */
  slots: Slot[];
  /** The role it says at least one of them is. */
  role: RoleId;
  /** The role whose turn it is published as ("herald"): a forgery is published as the Herald's. */
  by: RoleId;
  /** The turn it was really made in. Not shown to players while it is published at dawn. */
  turn: number;
  /** Published at dawn rather than at once. */
  atDawn: boolean;
  /** A Forger's: revealed only after the game. */
  forged?: boolean;
}

export interface GameState {
  /** The role each seat was dealt: it decides who wakes when, whatever happens to the card later. */
  dealt: RoleId[];
  /** The card each seat holds now. */
  cards: RoleId[];
  center: RoleId[];
  /** The roles dealt to the centre, in place (the census reads them; `center` changes as cards move). */
  dealtCenter: RoleId[];
  /** Keys of the slots whose card has changed tonight. */
  moved: string[];
  shown: Shown[];
  /** Cards a Torchbearer revealed: the seat, and the role it was seen as. Everyone is shown them at dawn. */
  revealed?: { seat: number; role: RoleId }[];
  /**
   * Card instances. Every card dealt is one instance, numbered by deal position (seat s's dealt card is instance s, the
   * nth centre card is instance players + n), so several copies of one role stay distinguishable. `inst` and `cinst`
   * are the instances at each seat and centre position now; `instRole` the role of each instance.
   */
  inst: number[];
  cinst: number[];
  instRole: RoleId[];
  /** Seats marked by cards, keyed by card INSTANCE: the Cuckoo's egg, the Oxpecker's bond. They bind to the card. */
  marks: Record<string, number>;
  /** Tokens lying on cards, keyed by the slot the card is in now: they move with the card. `distort`: a role, or null for random. */
  tokens: Record<string, { distort?: RoleId | null }>;
  /** Viewer distortions, by seat: that player's looks at centre cards show a wrong role (a chosen one, or null: random). */
  veils: Record<string, { role: RoleId | null }>;
  /** Bites: the seat bitten and the Biter's seat. A bite binds to the SEAT. */
  bitten: { seat: number; by: number }[];
  /** Copies, by card INSTANCE: the role a copier's card has become (shared/roles.ts `adopt`, or a Turncoat's `convert`). */
  adopted: Record<string, RoleId>;
  /** Copies that are PASSIVE (a Turncoat's), by card instance: team, Werewolf, win and vote powers only; group wakes but no own actions, no chat or day powers. */
  passive?: Record<string, true>;
  /** Card instances that became a Phoenix at dawn (an Heir's card, when no player held a Phoenix). */
  phoenixInst: number[];
  /** Card instances that became another role at dawn, by instance (a Whelp's card became a Werewolf: no player held one). Absent in older games. */
  turned?: Record<string, RoleId>;
  /**
   * What each player believes their own card is, by seat: the role they were dealt, updated only by what they learn
   * about their own card tonight (a look at it, a swap into a card they had just seen, a copy); null once they know it
   * changed but not to what (a blind swap). Moves made by others never change it. Internal: never shown to a player.
   * Absent in games dealt before it existed: then the dealt roles.
   */
  beliefs?: (RoleId | null)[];
  /** The night is over. */
  dawn: boolean;
  rules: Rules;
  /** The night order in force: its entries (shared/nightOrder.ts) in the order they resolve. Absent in games dealt before the order was a setting: then the default. */
  order?: Entry[];
  /**
   * For each action of the deck, the card instances that perform it (seats and centre cards alike), in an order fixed
   * at the deal by its own random draw. It is the order the copies of a mutating stack act in, and it says which card
   * is "copy k" of a stack the host unpacked. Never shown to a player as a number.
   */
  bind?: Record<ActionId, number[]>;
}

/** One actor's place in their night script. */
export interface Progress {
  step: number;
  picks: Record<string, Slot[]>;
  /** Roles seen at each step that looked at a card's role. */
  seen: Record<string, RoleId[]>;
  done: boolean;
}
export const shapeOf = (state: GameState): Shape => ({ players: state.dealt.length, center: state.center.length, deck: [...state.dealt, ...state.dealtCenter] });
/** The night order in force in a game (the default for the deal when the game records none). */
export const orderOf = (state: GameState): Entry[] => state.order ?? applyRuleOrder(nightSchedule([...state.dealt, ...state.dealtCenter]), state.rules);
/** The card instances that perform an action, in the order fixed at the deal (deal order where the game records none). */
export const bindOf = (state: GameState, action: ActionId): number[] => state.bind?.[action] ?? state.instRole.flatMap((r, i) => (turnsOf(r).includes(action) ? [i] : []));
/** What a card instance IS for every rule (team, Werewolf, win, powers): what it turned into at dawn, else its copy if it is a copier that copied. */
export const effRole = (state: GameState, inst: number): RoleId => state.turned?.[String(inst)] ?? state.adopted[String(inst)] ?? state.instRole[inst];
/** The team a seat plays for right now: the Werewolf team if bitten, else the team of the card it holds (copies and turns applied). */
export const seatTeam = (state: GameState, seat: number): Team => (state.bitten.some(b => b.seat === seat) ? "werewolf" : ROLE[effRole(state, state.inst[seat])].team);
/** Whether another player than `seat` was DEALT a card that passes for `role` (the role itself, or a twin that looks as it). */
export const dealtPassingFor = (state: GameState, role: RoleId, seat = -1) => state.dealt.some((r, i) => i !== seat && (ROLE[r]?.looksAs ?? r) === role);
/** The role a seat acts and speaks as: the effective role of the card it was DEALT (instance = seat); a passive copy acts and speaks as its own card. */
export const actingRole = (state: GameState, seat: number): RoleId => (state.passive?.[String(seat)] ? state.instRole[seat] : effRole(state, seat));
/** Whether a card instance is a Phoenix (by role, by copy, or as an Heir's card turned at dawn). */
export const isPhoenix = (state: GameState, inst: number) => ROLE[effRole(state, inst)]?.tags.includes("phoenix") || state.phoenixInst.includes(inst);
/** The roles each seat holds now, as every rule reads them (copies applied). */
export const heldRoles = (state: GameState) => state.inst.map(i => effRole(state, i));
export const freshProgress = (): Progress => ({ step: 0, picks: {}, seen: {}, done: false });

/** A copied journal line: what the player dealt a role did and learned at one of its steps. */
export interface Overheard { step: string; ev: LogEvent }

export type LogEvent =
  | { kind: "look"; slots: Slot[]; roles?: RoleId[]; teams?: Team[] }
  | { kind: "swap"; a: Slot; b: Slot }
  | { kind: "seats"; label: string; seats: number[]; /** With a `named` learnSeats: the role each seat was dealt. */ roles?: RoleId[] }
  | { kind: "moved"; slots: Slot[]; moved: boolean[] }
  | { kind: "rotate"; slots: Slot[] }
  /** "At least one of `slots` is `roles[0]`" (one role, two cards). */
  | { kind: "announce"; slots: Slot[]; roles: RoleId[]; atDawn: boolean }
  | { kind: "count"; label: string; n: number }
  /** A look at a player's card, and whether it is shown to everyone at dawn (a Centaur-team card) or not. */
  | { kind: "reveal"; seat: number; role: RoleId; shown: boolean }
  | { kind: "census"; roles: RoleId[]; of: number; covers?: { seat: number; role: RoleId | null }[] }
  /** A distortion cast: on a card (`slot`) or on a viewer (`viewer`); `role` null means a random wrong role per look. */
  | { kind: "distort"; slot?: Slot; viewer?: number; role: RoleId | null }
  /** Proclamation k named `slots[2k]` and `slots[2k+1]`, and said at least one of them is `roles[k]`. */
  | { kind: "witness"; by: RoleId; slots: Slot[]; roles: RoleId[] }
  /** A forged proclamation: "at least one of `slots` is `roles[0]`". */
  | { kind: "forge"; slots: Slot[]; roles: RoleId[]; as: RoleId }
  | { kind: "overhear"; role: RoleId; copied: Overheard[] }
  | { kind: "bite"; seat: number; took: boolean }
  | { kind: "mark"; seat: number; label: string; public: boolean; unheld?: boolean }
  /** Whether another player was dealt a card passing for `role` (the Apprentice Sage's first step). */
  | { kind: "dealt"; role: RoleId; dealt: boolean }
  | { kind: "compare"; slots: Slot[]; same: boolean }
  /** Dawn notices, each to the seat it concerns. */
  | { kind: "bitten"; by: number | null }
  /** The card this seat holds turned at dawn: into a Phoenix (an Heir's; `role` absent in older games) or a Werewolf (a Whelp's, with the census when the table's rule gives one). */
  | { kind: "heir"; role?: RoleId; census?: RoleId[] }
  /** A copier became this role (the card's true identity); `passive`: a Turncoat's copy, of the role it was shown. */
  | { kind: "adopt"; role: RoleId; passive?: boolean }

  /** A step the actor had queued that turned out not to happen. */
  | { kind: "void"; why: string }
  /** The Moon-Thief's swap, made as the vote phase ended. */
  | { kind: "daySwap"; a: number; b: number }
  /** A Hush's cut: the seat, and the window (ms timestamps). Logged only when the game ends. */
  | { kind: "cut"; seat: number; from: number; until: number }
  | { kind: "skip" };

export interface LogEntry {
  turn: number;
  /** The actor, or the seat a dawn notice is for; -1 for something the game itself did. */
  seat: number;
  role: RoleId;
  step: string;
  /** How the decision was made. */
  via: "auto" | "queued" | "live" | "forced";
  ev: LogEvent;
  /** A conditional plan's choice: what the actor saw, and the branch it matched (null: `otherwise`). */
  cond?: { saw: RoleId[]; branch: RoleId[] | null; /** The branch's conditions on what the actor had learned. */ when?: Cond[] };
  /**
   * What only the post-game log may show: the true cards behind a glamoured look, where an Eavesdropper's copy came
   * from. Views strip it until the game has ended.
   */
  hidden?: {
    truth?: RoleId[]; cards?: RoleId[]; source?: number | "ghost" | "none"; role?: RoleId;
    /** Night noise (rule nightNoise), per card of a look: null where the look was reported faithfully, else the role it would have shown without the noise. */
    noise?: (RoleId | null)[];
    /** For an overheard or ghost result: the truth behind each copied line that held a noisy look (null for the others). */
    copied?: ({ truth: RoleId[]; noise: (RoleId | null)[] } | null)[];
    /** Where this actor stood among the card instances of a mutating stack (from 1). A player sees their own only under the rule revealInstance. */
    instance?: { n: number; of: number };
  };
}

export function shuffle<T>(xs: readonly T[], rng: Rng): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/** A state with the cards already in place: the first `players` cards to the seats in order, the rest to the centre. */
export function dealFixed(cards: RoleId[], players: number, rules: Partial<Rules> = {}, order?: readonly Entry[] | null, bindRng?: Rng): GameState {
  if (cards.length < players + CENTER_MIN) throw new Error("The deck is too small for this table.");
  const dealt = cards.slice(0, players), center = cards.slice(players);
  return {
    dealt, cards: [...dealt], center: [...center], dealtCenter: [...center],
    inst: dealt.map((_, i) => i), cinst: center.map((_, i) => players + i), instRole: [...cards],
    moved: [], shown: [], marks: {}, tokens: {}, veils: {}, bitten: [], adopted: {}, phoenixInst: [], dawn: false, rules: { ...DEFAULT_RULES, ...rules }, order: applyRuleOrder(nightSchedule(cards, order), rules),
    // Which card is which copy of a stack: its own draw (`bindRng`), so it follows neither the seating nor the deal.
    bind: Object.fromEntries(turnsInDeck(cards).map(a => { const inst = cards.flatMap((r, i) => (turnsOf(r).includes(a) ? [i] : [])); return [a, bindRng ? shuffle(inst, bindRng) : inst]; })),
  };
}

/**
 * A shuffled deck whose first `players` cards (the seats) meet the table's required cards (shared/mustDeal.ts). The
 * whole deck is reshuffled until they do, so every deal that qualifies is equally likely. Without requirements this
 * is one plain shuffle, and draws exactly what one draws. A Sire's deck also keeps a Werewolf card in the centre, and
 * under the "One of each in the centre" rule (`mixedCentre`) every team of the deck has a card there.
 */
export function shuffleDeck(deck: RoleId[], players: number, rng: Rng, mustDeal?: MustDeal | null, mixedCentre = false): RoleId[] {
  const required = requiredCards(deck, mustDeal);
  if (required.length > players) throw new Error("There are too few players to hold every required card.");
  const centre = centreNeeds(deck);
  if (!requirementsFit(deck, required)) throw new Error("No deal can meet this deck's requirements.");
  const teams = mixedCentre ? [...new Set(deck.map(r => ROLE[r].team))] : [];
  if (mixedCentre && mixedCentreProblem(deck, players, required)) throw new Error("No deal can put a card of every team in the centre.");
  for (;;) {
    const cards = shuffle(deck, rng);
    if (meetsRequired(cards.slice(0, players), required) && centre.every(r => cards.slice(players).includes(r)) && teams.every(t => cards.slice(players).some(r => ROLE[r].team === t))) return cards;
  }
}


export function deal(deck: RoleId[], players: number, rng: Rng, rules: Partial<Rules> = {}, order?: readonly Entry[] | null): GameState {
  return dealFixed(shuffleDeck(deck, players, rng, null, rules.mixedCentre), players, rules, order, rng);
}

/**
 * The night's entries, in the order in force: one per night action any card of the deck performs, whether that card is
 * dealt or lies in the centre (or one per copy, for a stack the host unpacked). `custom` is the table's own order
 * (shared/nightOrder.ts `nightSchedule`); without it, the default derived from the actions' phases and constraints.
 */
export function nightTurns(deck: RoleId[], custom?: readonly Entry[] | null): Entry[] {
  return nightSchedule(deck.filter(r => ROLE[r]), custom);
}

// ───────────────────────────── steps ─────────────────────────────

export function legalTargets(step: StepDef, seat: number, { players, center }: Shape): Slot[] {
  if (!step.pick) return [];
  const out: Slot[] = [];
  for (const pool of step.pick.pools) {
    if (pool === "self") out.push({ k: "p", i: seat });
    if (pool === "others") for (let i = 0; i < players; i++) if (i !== seat) out.push({ k: "p", i });
    // A neighbour is listed once, even at a table of two where both neighbours are the same seat.
    const add = (i: number) => { if (!out.some(s => s.k === "p" && s.i === i)) out.push({ k: "p", i }); };
    if (pool === "cw") add((seat + 1) % players);
    if (pool === "ccw") add((seat + players - 1) % players);
    if (pool === "center") for (let i = 0; i < center; i++) out.push({ k: "c", i });
  }
  return out;
}

const TAG_WORDS: Record<string, string> = { pack: "a card of the pack", wolf: "a Werewolf card" };
/** Whether a step happens at all for this actor (the lone-wolf rule), and if not, why. */
export function stepApplies(step: StepDef, seat: number, state: GameState, progress?: Progress): boolean {
  return stepVoid(step, seat, state, progress) === null;
}
function stepVoid(step: StepDef, seat: number, state: GameState, progress?: Progress): string | null {
  if (step.insteadOf && progress?.picks[step.insteadOf]) return "you chose the other look instead";
  if (step.onlyAfter && progress && !progress.picks[step.onlyAfter]) return "you declined the step before";
  if (step.onlyIfAlone && state.dealt.some((r, i) => i !== seat && ROLE[r].tags.includes(step.onlyIfAlone!))) return `another player was dealt ${TAG_WORDS[step.onlyIfAlone] ?? `a "${step.onlyIfAlone}" card`}, so you were not alone`;
  if (step.names && !legalRoles(step, shapeOf(state).deck!, state.dealt[seat]).length) return "there was no role you could name";
  if (step.ifRule && !state.rules[step.ifRule as keyof Rules]) return "the table rule it depends on is off";
  if (step.unlessCopied && state.passive?.[String(seat)]) return "you had already become a copy";
  if (step.ifNotDealt && dealtPassingFor(state, step.ifNotDealt, seat)) return `another player was dealt ${aRole(step.ifNotDealt)}`;
  return null;
}

/** A step with nothing to decide: it just happens when the actor's turn comes. */
export const isAuto = (step: StepDef) => !step.pick && !step.optional && !step.names;

function roleProblem(step: StepDef, shape: Shape, role: RoleId | VarRef | undefined, actor?: RoleId, vars: NightVar[] = []): string | null {
  if (!step.names) return role ? "This step takes no role." : null;
  if (!role) return "Name a role as well.";
  if (isVar(role)) return role.except || role.nearest ? "\"except\" and \"nearest\" are for targets only." : varProblem(role.var, "roles", vars);
  const legal = legalRoles(step, shape.deck ?? Object.keys(ROLE), actor);
  // Listed in alphabetical order: the engine's own deck order during a game is the deal, which must not show.
  return legal.includes(role) ? null : `You cannot name ${roleName(role)} here: choose one of ${legal.map(roleName).sort().join(", ") || "(none)"}.`;
}

/** The variables that can give this step a target: those that hold cards which may be legal here, and which it does not act on already. */
export const targetVars = (step: StepDef, seat: number, shape: Shape, vars: NightVar[]): NightVar[] => {
  const legal = legalTargets(step, seat, shape);
  return vars.filter(v => v.type === "cards" && !(v.picked && reuses(step, v.id.slice(0, v.id.lastIndexOf(".")))) && legalTargets({ ...step, pick: { pools: v.pools ?? [], count: 1 } }, seat, shape).some(t => legal.some(l => sameSlot(l, t))));
};

/** Why a decision is not legal at a step, or null. `vars`: the variables it may use (none by default). */
export function validDecision(step: StepDef, seat: number, shape: Shape, d: Decision, actor?: RoleId, vars: NightVar[] = []): string | null {
  if (d.kind === "skip") return !step.optional ? "This step cannot be skipped." : null;
  if (d.kind === "do") return step.pick ? "Choose a target." : step.names ? "Name a role." : null;
  if (d.kind === "name") return step.pick ? "Choose a target (and a role)." : roleProblem(step, shape, d.role, actor, vars);
  if (!step.pick) return step.names ? "This step takes a role only: use { \"kind\": \"name\", \"role\": <id> }." : "This step takes no target.";
  const count = pickCount(step, shape);
  // A target rule: the targets are drawn when the action resolves, so none are given now.
  if (d.random) {
    if (d.targets.length) return "With \"random\", leave \"targets\" empty: they are drawn when your action resolves.";
    for (const a of d.random.avoid) { const err = a === "known" || a === "seen" ? null : varProblem(a, "cards", vars); if (err) return err; }
    return roleProblem(step, shape, d.role, actor, vars);
  }
  if (d.targets.length !== count) return `Choose ${count} target${count === 1 ? "" : "s"}.`;
  const legal = legalTargets(step, seat, shape);
  for (const [n, t] of d.targets.entries()) {
    if (isVar(t)) {
      const err = varProblem(t.var, "cards", vars) ?? (t.except ? varProblem(t.except, "cards", vars) : null);
      if (err) return err;
      if (!targetVars(step, seat, shape, vars).some(v => v.id === t.var)) return `"${t.var}" is never a legal target at this step.`;
      continue;
    }
    if (!legal.some(l => sameSlot(l, t))) return `That target is not allowed${t.k === "p" && t.i === seat && !legal.some(l => l.k === "p" && l.i === seat) ? " (not your own card)" : ""}: choose from legalTargets.`;
    if (d.targets.findIndex(o => !isVar(o) && sameSlot(o, t)) !== n) return "Choose different targets.";
  }
  return roleProblem(step, shape, d.role, actor, vars);
}

export function validPlan(role: RoleDef, stepId: string, seat: number, shape: Shape, plan: StepPlan): string | null {
  const step = role.steps?.find(s => s.id === stepId);
  if (!step) return "No such step.";
  if (isAuto(step)) return "Nothing to decide at this step.";
  const vars = varsFor(role, stepId);
  for (const b of plan.branches) {
    if (!b.roles?.length && !b.when?.length) return "A branch needs \"roles\" or \"when\".";
    if (!vars.length || (b.roles?.length && !condSource(role, stepId))) return vars.length ? "This step does not follow a look at a card: use \"when\" for its conditions." : "This step has nothing to be conditional on.";
    for (const c of b.when ?? []) { const err = condProblem(c, vars); if (err) return err; }
  }
  for (const d of [...plan.branches.map(b => b.decision), ...(plan.otherwise ? [plan.otherwise] : [])]) {
    const err = validDecision(step, seat, shape, d, role.id, vars);
    if (err) return err;
  }
  return null;
}

/** A target may be used once: the usable cards of a variable, given those already taken. */
function usable(t: VarRef, legal: Slot[], taken: Slot[], value: (id: string) => VarValue): Slot[] {
  const out = t.except ? value(t.except).cards ?? [] : [];
  return legal.filter(l => value(t.var).cards?.some(c => sameSlot(c, l)) && ![...out, ...taken].some(x => sameSlot(x, l)));
}
/**
 * A decision with its variables replaced by values, or null if one of them holds nothing usable here. A variable that
 * holds several gives one of them at random. With `fill`, what is missing is drawn at random among what is legal
 * instead. Draws nothing unless the decision uses a variable.
 */
function settle(d: Decision, step: StepDef, seat: number, shape: Shape, value: (id: string) => VarValue, rng: Rng, actor: RoleId, fill = false): Settled | null {
  if (d.kind !== "pick" && d.kind !== "name") return d;
  const one = <T>(xs: T[]): T | undefined => (xs.length > 1 ? xs[Math.floor(rng() * xs.length)] : xs[0]);
  let role: RoleId | undefined;
  if (isVar(d.role)) {
    const legal = legalRoles(step, shape.deck ?? Object.keys(ROLE), actor), held = value(d.role.var).roles ?? [];
    role = one(legal.filter(r => held.includes(r))) ?? (fill ? one(legal) : undefined);
    if (!role) return null;
  } else role = d.role;
  if (d.kind === "name") return { kind: "name", role: role! };
  const legal = legalTargets(step, seat, shape);
  const out: (Slot | null)[] = d.targets.map(t => (isVar(t) ? null : t));
  const taken = () => out.filter((x): x is Slot => !!x);
  for (const pass of [false, true]) for (const [n, t] of d.targets.entries()) {
    if (!isVar(t) || out[n]) continue;
    if (pass && !fill) return null;
    const pool = pass ? legal.filter(l => !taken().some(x => sameSlot(x, l))) : usable(t, legal, taken(), value);
    const away = (x: Slot) => (x.k === "p" ? (x.i - seat + shape.players) % shape.players : shape.players + x.i);
    out[n] = (!pass && t.nearest ? [...pool].sort((a, b) => away(a) - away(b))[0] : one(pool)) ?? null;
  }
  return { kind: "pick", targets: taken(), ...(role ? { role } : {}), ...(d.random ? { random: d.random } : {}) };
}

/** How many distinct legal decisions a step has (ordered target choices × named roles, plus declining). */
export function decisionCount(step: StepDef, seat: number, shape: Shape, actor?: RoleId): number {
  const roles = step.names ? legalRoles(step, shape.deck ?? Object.keys(ROLE), actor).length : 1;
  let picks = 1;
  if (step.pick) { const n = legalTargets(step, seat, shape).length, k = pickCount(step, shape); for (let i = 0; i < k; i++) picks *= n - i; }
  return picks * roles + (step.optional ? 1 : 0);
}

/** A uniformly random legal decision: every ordered choice of targets, every named role, and declining weigh the same. */
export function randomDecision(step: StepDef, seat: number, shape: Shape, rng: Rng, actor?: RoleId): Settled {
  const roles = legalRoles(step, shape.deck ?? Object.keys(ROLE), actor);
  const total = decisionCount(step, seat, shape, actor);
  if (step.optional && Math.floor(rng() * total) === 0) return { kind: "skip" };
  const role = () => roles[Math.floor(rng() * roles.length)];
  if (step.pick) {
    const targets = shuffle(legalTargets(step, seat, shape), rng).slice(0, pickCount(step, shape));
    return step.names ? { kind: "pick", targets, role: role() } : { kind: "pick", targets };
  }
  if (step.names) return { kind: "name", role: role() };
  return { kind: "do" };
}

function resolveRef(ref: Ref, seat: number, players: number, picks: Slot[], progress: Progress): Slot {
  if (ref === "self") return { k: "p", i: seat };
  if ("pick" in ref && !("from" in ref)) return picks[ref.pick];
  if ("from" in ref) return progress.picks[ref.from][ref.pick];
  const base = resolveRef(ref.cw, seat, players, picks, progress);
  if (base.k !== "p") throw new Error("Only a seat has a clockwise neighbour.");
  let i = (base.i + 1) % players;
  if (i === seat) i = (i + 1) % players;
  return { k: "p", i };
}

export const cardAt = (state: GameState, s: Slot) => (s.k === "p" ? state.cards[s.i] : state.center[s.i]);
const instAt = (state: GameState, s: Slot) => (s.k === "p" ? state.inst[s.i] : state.cinst[s.i]);
/** Puts a card (role and instance) at a slot. */
function setCard(state: GameState, s: Slot, r: RoleId, inst: number) {
  if (s.k === "p") { state.cards[s.i] = r; state.inst[s.i] = inst; } else { state.center[s.i] = r; state.cinst[s.i] = inst; }
}
/** A random role from the deck other than `not`, for random distortions. */
function wrongRole(state: GameState, not: RoleId, rng: Rng): RoleId {
  const pool = [...new Set(state.instRole)].filter(r => r !== not);
  return pool.length ? pool[Math.floor(rng() * pool.length)] : not;
}

/**
 * What an actor sees at a slot, in this order: a twin card shows its original (if it is that kind of twin); a
 * distortion on the card shows its role instead (the latest cast wins); then, for a look at a centre card, a veil on
 * the viewer shows its role instead. Distortions are defector noise: the Werewolf team's own looks see the truth.
 */
export function seenAt(state: GameState, s: Slot, actor: number, rng: Rng): { role: RoleId; truth: RoleId } {
  const truth = cardAt(state, s);
  if (actor >= 0 && ROLE[state.dealt[actor]].team === "werewolf") return { role: truth, truth };
  let role = ROLE[truth].looksAs ?? truth;
  const token = state.tokens[slotKey(s)];
  if (token && "distort" in token) role = token.distort ?? wrongRole(state, truth, rng);
  const veil = s.k === "c" && actor >= 0 ? state.veils[String(actor)] : undefined;
  if (veil) role = veil.role ?? wrongRole(state, truth, rng);
  return { role, truth };
}

// ───────────────────────────── night information ─────────────────────────────

/** The journal events that tell a player something (as opposed to recording what they did). */
export type InfoEvent = Extract<LogEvent, { kind: "seats" | "moved" | "count" | "census" | "witness" | "overhear" | "announce" | "adopt" | "bitten" | "heir" | "dealt" | "compare" }>;
/**
 * One piece of information on its way to a player at night. `card`: a single view of a single card, where `shown` is
 * what the viewer is about to be told (after twins and distortions) and `truth` is the card. `event`: any other kind,
 * carried as the journal event it will become.
 */
export type NightInfo =
  | { kind: "card"; truth: RoleId; shown: RoleId; /** The view feeds an engine action on this same card that spares it noise (shared/roles.ts `actsOnCard`: a copied card). */ spared?: boolean; /** A team-only look: the viewer is told only the team of `shown`. */ team?: boolean; /** Set by `inform` when noise struck: what the view would have shown without it. */ unnoised?: RoleId }
  | { kind: "event"; ev: InfoEvent };

/**
 * THE gate for night information: everything a player is told at night (a card seen, a count, a census, a notice at
 * dawn) passes through here on its way to their journal, so the table's night noise (rule `nightNoise`) is applied in
 * one place and a new kind of information gets a decision here instead of new plumbing.
 *
 * Card views: with probability nightNoise% the viewer is told the role of a card drawn uniformly from the deck in play
 * (every card instance alike, so a role with several copies weighs more). Nothing is excluded: the draw may be the true
 * card or what the view would have shown anyway, so the chance of wrong information is a little under the setting. The
 * card is untouched; each view is its own draw, from the game's random source. With no noise nothing is drawn, so the
 * random stream is exactly what it was without the rule. A team-only look (`team`) is told the drawn card's team.
 * `unnoised` is set only when the draw changed what the viewer is told (the role, or for a team-only look the team).
 * Exception: a view marked `spared` (the card a copier is copying) is never noisy and draws nothing either.
 *
 * Every other kind passes through unchanged: by the owner's decision, noise affects card views only.
 * What the game DOES with a card (a copy, a bite, a count) always follows the truth: noise only changes what is told.
 */
export function inform<T extends NightInfo>(state: GameState, rng: Rng, info: T): T {
  const chance = state.rules.nightNoise ?? 0;
  if (info.kind === "card") {
    if (!(chance > 0) || info.spared || rng() * 100 >= chance) return info;
    const drawn = state.instRole[Math.floor(rng() * state.instRole.length)];
    const changed = info.team ? ROLE[drawn].team !== ROLE[info.shown].team : drawn !== info.shown;
    return changed ? { ...info, shown: drawn, unnoised: info.shown } : info;
  }
  switch (info.ev.kind) {
    case "seats":    // who was dealt what (the pack, the allies' Werewolves, the brood)
    case "moved":    // the Sentry's movement notice
    case "count":    // the Herder's count, the Outrider's count, the Show Pony's count
    case "dealt":    // the Apprentice Sage's "was a Sage dealt?"
    case "compare":  // the Assayer's same team or not
    case "census":   // the roles dealt to the centre
    case "witness":  // a proclamation seen in the making
    case "overhear": // a copy of another player's night (its card views were already drawn when they were made)
    case "announce": // a proclamation, signed by the game
    case "adopt":    // what a copier became
    case "bitten":   // dawn notices
    case "heir":
      return info;
  }
}

/** Moves the tokens of several slots along with their cards: `to[i]` receives what lay on `from[i]`. */
function moveTokens(state: GameState, from: Slot[], to: Slot[]) {
  const held = from.map(s => state.tokens[slotKey(s)]);
  for (const s of from) delete state.tokens[slotKey(s)];
  to.forEach((s, i) => { if (held[i]) state.tokens[slotKey(s)] = held[i]; });
}

type Applied = { ev: LogEvent; hidden?: LogEntry["hidden"] } | null;
const INFORMATION = LEARNING_EFFECTS;
/** The journal events of a player who looked at a card or moved one (the Dewreader's tracks). */
const ACTIVE: LogEvent["kind"][] = ["look", "swap", "rotate", "announce"];

interface Ctx { state: GameState; seat: number; picks: Slot[]; named?: RoleId; progress: Progress; stepId: string; turn: number; rng: Rng; history: LogEntry[]; /** The script being run, when its actions really happen (not for a ghost result, where nothing but looks does). */ script?: StepDef[]; /** A ghost result: told as another player holding the role would be, so the actor's own seat is not left out of a list of seats. */ ghost?: true }

/** A ref of step `of`, resolved while step `c.stepId` runs; null if it needs picks not made yet. */
function refNow(ref: Ref, of: string, c: Ctx): Slot | null {
  const own = of === c.stepId ? c.picks : c.progress.picks[of];
  const known = (r: Ref): boolean => r === "self" || ("cw" in r ? known(r.cw) : "from" in r ? !!c.progress.picks[r.from]?.[r.pick] : !!own?.[r.pick]);
  return known(ref) ? resolveRef(ref, c.seat, c.state.dealt.length, own ?? [], c.progress) : null;
}
/** Whether a look at `slot` feeds an action of this script that spares it night noise: the card a copier copies. */
function sparedNoise(slot: Slot, c: Ctx): boolean {
  return !!c.script?.some(step => step.effects.some(e => { const a = actsOnCard(e); const s = a?.sparesNoise ? refNow(a.ref, step.id, c) : null; return !!s && sameSlot(s, slot); }));
}

function applyEffect(e: Effect, c: Ctx): Applied {
  const { state, seat, picks, progress } = c;
  const touch = (s: Slot) => { if (!state.moved.includes(slotKey(s))) state.moved.push(slotKey(s)); };
  const players = state.dealt.length;
  const ref = (r: Ref) => resolveRef(r, seat, players, picks, progress);
  /** Information that is not a single card view: through the gate as the event it will be in the journal. */
  const told = <E extends InfoEvent>(ev: E): E => inform(state, c.rng, { kind: "event", ev }).ev;
  const beliefs = () => (state.beliefs ??= [...state.dealt]);
  const own = (s: Slot) => s.k === "p" && s.i === seat;
  /** The role the actor saw at `slot` earlier in this script (as told), if they looked at it. */
  const sawAt = (slot: Slot): RoleId | null => {
    for (const [step, roles] of Object.entries(progress.seen)) {
      const at = (step === c.stepId ? picks : progress.picks[step] ?? []).findIndex(s => sameSlot(s, slot));
      if (at >= 0 && roles[at]) return roles[at];
    }
    return null;
  };
  switch (e.kind) {
    case "look": {
      const slots = e.targets === "picks" ? picks : e.targets.map(ref);
      const views = slots.map(s => seenAt(state, s, seat, c.rng));
      // Each card seen goes through the gate on its own. Everything after this line (the journal, the plan's branches,
      // a team-only look) uses what the viewer was TOLD.
      const seen = views.map((x, i) => inform<Extract<NightInfo, { kind: "card" }>>(state, c.rng, { kind: "card", truth: x.truth, shown: x.role, ...(e.reveal === "team" ? { team: true } : {}), ...(sparedNoise(slots[i], c) ? { spared: true } : {}) }));
      const roles = seen.map(x => x.shown);
      const noisy = seen.some(x => x.unnoised !== undefined);
      const hidden = noisy || seen.some(x => x.shown !== x.truth) ? { truth: seen.map(x => x.truth), ...(noisy ? { noise: seen.map(x => x.unnoised ?? null) } : {}) } : undefined;
      if (e.reveal === "role") {
        progress.seen[c.stepId] = roles;
        slots.forEach((s, i) => { if (own(s)) beliefs()[seat] = roles[i]; });
        return { ev: { kind: "look", slots, roles }, hidden };
      }
      return { ev: { kind: "look", slots, teams: roles.map(r => ROLE[r].team) }, hidden };
    }
    case "swap": {
      const a = ref(e.a), b = ref(e.b);
      if (sameSlot(a, b)) return null;
      const ca = cardAt(state, a), ia = instAt(state, a);
      // The actor's belief about their own card follows a swap into a card they had just seen; otherwise it is lost.
      if (own(a) || own(b)) beliefs()[seat] = sawAt(own(a) ? b : a);
      setCard(state, a, cardAt(state, b), instAt(state, b)); setCard(state, b, ca, ia);
      moveTokens(state, [a, b], [b, a]);
      touch(a); touch(b);
      return { ev: { kind: "swap", a, b } };
    }
    case "swapIn": {
      const found = shuffle(state.center.flatMap((r, i) => (r === e.role ? [i] : [])), c.rng)[0];
      if (found === undefined) return { ev: { kind: "void", why: `Nothing happened, because no ${roleName(e.role)} card lay in the centre.` } };
      return applyEffect({ kind: "swap", a: e.with, b: { from: "centre", pick: 0 } }, { ...c, progress: { ...progress, picks: { ...progress.picks, centre: [{ k: "c", i: found }] } } });
    }
    case "rotate": {
      const held = picks.map(s => cardAt(state, s)), insts = picks.map(s => instAt(state, s));
      const next = picks.map((_, i) => picks[(i + 1) % picks.length]);
      if (picks.some(own)) beliefs()[seat] = null;
      picks.forEach((s, i) => { setCard(state, next[i], held[i], insts[i]); touch(s); });
      moveTokens(state, picks, next);
      return { ev: { kind: "rotate", slots: picks } };
    }
    case "announce": {
      // The two cards as the Herald's eyes see them (distortion applies); the game names one of the two at random.
      const seen = picks.map(s => seenAt(state, s, seat, c.rng));
      const role = seen[Math.floor(c.rng() * seen.length)].role;
      const atDawn = state.rules.dawnProclamations;
      // Always published as the Herald's, whoever made it (a Pale Herald, a copier): the label must not tell them apart.
      state.shown.push({ slots: picks, role, by: "herald", turn: c.turn, atDawn });
      return { ev: told({ kind: "announce", slots: picks, roles: [role], atDawn }), hidden: { cards: seen.map(x => x.role), ...(seen.some(x => x.role !== x.truth) ? { truth: seen.map(x => x.truth) } : {}) } };
    }
    case "count": return { ev: told({ kind: "count", label: e.label, n: state.cinst.filter(i => ROLE[effRole(state, i)].tags.includes(e.tag)).length }) };
    case "countNeighbours": {
      const next = [...new Set([(seat + players - 1) % players, (seat + 1) % players])].filter(i => i !== seat);
      return { ev: told({ kind: "count", label: e.label, n: next.filter(i => seatTeam(state, i) === e.team).length }) };
    }
    case "convert": {
      // By what the actor was SHOWN at this step (a disguise or night noise can fool it), not the card's truth.
      const shown = progress.seen[c.stepId]?.[0];
      if (!shown || !ROLE[shown] || ROLE[shown].team === "centaur") return null;
      state.adopted[String(seat)] = shown; // the actor's dealt card is instance `seat`
      (state.passive ??= {})[String(seat)] = true;
      beliefs()[seat] = shown;
      return { ev: told({ kind: "adopt", role: shown, passive: true }) };
    }
    case "learnDealt": return { ev: told({ kind: "dealt", role: e.role, dealt: dealtPassingFor(state, e.role, seat) }) };
    case "compare": {
      const seen = picks.map(s => seenAt(state, s, seat, c.rng));
      return { ev: told({ kind: "compare", slots: picks, same: new Set(seen.map(x => ROLE[x.role].team)).size === 1 }) };
    }
    case "followSwaps": {
      // Seats only: which players' cards the swaps made so far tonight at that step exchanged (never the cards).
      const seats = [...new Set(c.history.filter(h => h.step === e.step && h.turn <= c.turn && h.ev.kind === "swap").flatMap(h => {
        const ev = h.ev as Extract<LogEvent, { kind: "swap" }>;
        return [ev.a, ev.b].flatMap(x => (x.k === "p" ? [x.i] : []));
      }))];
      return { ev: told({ kind: "seats", label: e.label, seats }) };
    }
    case "adopt": {
      // Copies are made in the copy phase, against the table as dealt: the card's own identity, never what another
      // copier is becoming. A copier that copies a copier card is a copy of that card: its team, and no night action.
      const role = state.instRole[instAt(state, picks[0])];
      state.adopted[String(seat)] = role; // the actor's dealt card is instance `seat`
      beliefs()[seat] = role;
      return { ev: told({ kind: "adopt", role }) };
    }
    case "census": {
      const roles = censusRoles(state, c.rng);
      if (!roles) return null;
      // Pack covers: each pack seat (by DEALT card) gets a different Centaur-team role from the centre to claim, the same
      // assignment for every pack member (it depends only on the deal), so their claims cannot collide with each other.
      const covers = state.rules.packCovers ? packCovers(state) : undefined;
      return { ev: told({ kind: "census", roles, of: state.dealtCenter.length, ...(covers ? { covers } : {}) }) };
    }
    case "distort": {
      const slot = picks[0];
      // A random card distortion picks its wrong role once, when cast, so every look at that card agrees; a random
      // viewer distortion draws afresh at each look.
      if (e.target === "card") {
        // Rule lureSparesPhoenix: a Lure's dress cannot land on the card DEALT as a Phoenix (wherever it lies now).
        if (state.rules.lureSparesPhoenix && c.stepId === "lure" && ROLE[state.instRole[instAt(state, slot)]]?.tags.includes("phoenix"))
          return { ev: { kind: "void", why: "Dress a card for the pyre: did not happen, because at this table the Lure may not dress the card dealt as the Phoenix" } };
        const role = e.value === "chosen" ? c.named! : e.value === "werewolf" ? "werewolf" : wrongRole(state, cardAt(state, slot), c.rng);
        state.tokens[slotKey(slot)] = { ...state.tokens[slotKey(slot)], distort: role };
        return { ev: { kind: "distort", slot, role: e.value === "random" ? null : role }, hidden: e.value === "random" ? { role } : undefined };
      }
      if (slot.k !== "p") throw new Error("Only a player can be veiled.");
      state.veils[String(slot.i)] = { role: e.value === "chosen" ? c.named! : null };
      return { ev: { kind: "distort", viewer: slot.i, role: e.value === "chosen" ? c.named! : null } };
    }
    case "witness": {
      const made = state.shown.filter(s => s.by === e.by && !s.forged);
      return { ev: told({ kind: "witness", by: e.by, slots: made.flatMap(s => s.slots), roles: made.map(s => s.role) }) };
    }
    case "forge": {
      state.shown.push({ slots: picks, role: c.named!, by: e.as, turn: c.turn, atDawn: true, forged: true });
      return { ev: { kind: "forge", slots: picks, roles: [c.named!], as: e.as } };
    }
    case "overhear": {
      const role = c.named!;
      let source = -1;
      for (let k = 1; k < players && source < 0; k++) { const i = (seat + k) % players; if (state.dealt[i] === role) source = i; }
      // A copied line that held a noisy look keeps its truth for the post-game log (only when there is one to keep).
      const behind = (hs: LogEntry["hidden"][]) => (hs.some(h => h?.noise) ? { copied: hs.map(h => (h?.noise ? { truth: h.truth!, noise: h.noise } : null)) } : {});
      if (source >= 0) {
        const lines = c.history.filter(h => h.seat === source && h.role === role && h.turn <= c.turn);
        return { ev: told({ kind: "overhear", role, copied: lines.map(h => ({ step: h.step, ev: h.ev })) }), hidden: { source, ...behind(lines.map(h => h.hidden)) } };
      }
      if (!state.rules.eavesdropGhost) return { ev: told({ kind: "overhear", role, copied: [] }), hidden: { source: "none" } };
      const ghost = ghostLooks(role, state, seat, c.turn, c.rng);
      return { ev: told({ kind: "overhear", role, copied: ghost.map(g => ({ step: g.step, ev: g.ev })) }), hidden: { source: "ghost", ...behind(ghost.map(g => g.hidden)) } };
    }
    case "bite": {
      const t = ref(e.target);
      if (t.k !== "p") throw new Error("Only a player can be bitten.");
      if (ROLE[effRole(state, instAt(state, t))].team === "werewolf" || state.bitten.some(b => b.seat === t.i)) return { ev: { kind: "bite", seat: t.i, took: false } };
      state.bitten.push({ seat: t.i, by: seat });
      return { ev: { kind: "bite", seat: t.i, took: true } };
    }
    case "mark": {
      const t = ref(e.target);
      if (t.k !== "p") throw new Error("Only a player can be marked.");
      state.marks[String(seat)] = t.i; // the actor's dealt card is instance `seat`
      return { ev: { kind: "mark", seat: t.i, label: e.label, public: e.public } };
    }
    case "learnSeats": {
      let seats = state.dealt.flatMap((r, i) => ((i !== seat || c.ghost) && ROLE[r].tags.includes(e.tag) ? [i] : []));
      if (e.limit !== undefined) seats = shuffle(seats, c.rng).slice(0, e.limit);
      return { ev: told({ kind: "seats", label: e.label, seats, ...(e.named ? { roles: seats.map(i => state.dealt[i]) } : {}) }) };
    }
    case "lookBelievers": {
      const b = beliefs();
      const slots: Slot[] = b.flatMap((r, i) => (i !== seat && r && ROLE[r]?.tags.includes(e.tag) ? [{ k: "p" as const, i }] : []));
      return applyEffect({ kind: "look", targets: "picks", reveal: "role" }, { ...c, picks: slots });
    }
    case "lookDealt": {
      const slots: Slot[] = state.dealt.flatMap((r, i) => (i !== seat && e.roles.includes(ROLE[r].looksAs ?? r) ? [{ k: "p" as const, i }] : []));
      return applyEffect({ kind: "look", targets: "picks", reveal: "role" }, { ...c, picks: slots });
    }
    case "learnActive": {
      const did = new Set(c.history.filter(h => h.turn <= c.turn && ACTIVE.includes(h.ev.kind) && !(h.ev.kind === "look" && !h.ev.slots.length)).map(h => h.seat));
      return { ev: told({ kind: "seats", label: e.label, seats: state.dealt.flatMap((_, i) => (i !== seat && did.has(i) ? [i] : [])) }) };
    }
    case "countLookers": {
      const lookers = new Set(c.history.filter(h => h.turn <= c.turn && h.seat !== seat && h.ev.kind === "look" && h.ev.slots.some(s => s.k === "p" && s.i === seat)).map(h => h.seat));
      return { ev: told({ kind: "count", label: e.label, n: lookers.size }) };
    }
    case "reveal": {
      const role = progress.seen[c.stepId]?.[0], at = picks[0];
      if (!role || at?.k !== "p") return null;
      const shown = ROLE[role].team === "centaur";
      if (shown) (state.revealed ??= []).push({ seat: at.i, role });
      return { ev: { kind: "reveal", seat: at.i, role, shown } };
    }
    case "learnMoved": {
      const slots: Slot[] = [...new Set([(seat + players - 1) % players, seat, (seat + 1) % players])].map(i => ({ k: "p" as const, i }));
      const moved = slots.map(s => state.moved.includes(slotKey(s)));
      return { ev: told(e.count ? { kind: "count", label: "Moved cards among your three", n: moved.filter(Boolean).length } : { kind: "moved", slots, moved }) };
    }
  }
}

/** What the table's Den Census rule tells a card of the pack about the centre as dealt (sorted), or null when the rule is off. */
function censusRoles(state: GameState, rng: Rng): RoleId[] | null {
  if (state.rules.census === "off") return null;
  let roles = [...state.dealtCenter];
  if (state.rules.census === "three") roles = shuffle(roles, rng).slice(0, 3);
  if (state.rules.census === "allButOne") roles = shuffle(roles, rng).slice(0, Math.max(0, roles.length - 1));
  return roles.sort();
}

/**
 * The Eavesdropper's own result when nobody holds the role it named: that role's information effects run from the
 * Eavesdropper's seat on random legal targets. Nothing moves, nothing is marked, and a proclamation becomes a private look.
 */
function ghostLooks(role: RoleId, state: GameState, seat: number, turn: number, rng: Rng): (Overheard & { hidden?: LogEntry["hidden"] })[] {
  const shape = shapeOf(state), progress = freshProgress(), out: (Overheard & { hidden?: LogEntry["hidden"] })[] = [];
  for (const step of ROLE[role].steps ?? []) {
    if (!stepApplies(step, seat, state, progress)) continue;
    const picks = step.pick ? shuffle(legalTargets(step, seat, shape), rng).slice(0, pickCount(step, shape)) : [];
    progress.picks[step.id] = picks;
    for (const e of step.effects) {
      const eff: Effect | null = e.kind === "announce" ? { kind: "look", targets: "picks", reveal: "role" } : INFORMATION.includes(e.kind) ? e : null;
      if (!eff) continue;
      const r = applyEffect(eff, { state, seat, picks, progress, stepId: step.id, turn, rng, history: [], ghost: true });
      if (r) out.push({ step: step.id, ev: r.ev, hidden: r.hidden });
    }
  }
  return out;
}

/**
 * Runs an actor's script as far as it can go: automatic steps happen, decided steps happen, and it stops at the first
 * step with no decision yet. With `force`, undecided steps get a uniformly random legal decision instead of stopping.
 * `live` names a step whose plan was just set during the actor's own turn, for the log. `history` is the night's log so
 * far (the Eavesdropper copies from it).
 *
 * `action` names the action being resolved: only its steps run (a character with several actions stops at the first
 * step that belongs to another), together with any earlier steps whose action already has no entry left to come (a
 * table's own order may place a character's later action first: it then waits for the earlier one). `at` is the index
 * of the entry being resolved, for that test. Without `action`, the whole script runs.
 */
export function advance(state: GameState, seat: number, plan: Plan, progress: Progress, turn: number, rng: Rng, opts: { force?: boolean; live?: string; history?: LogEntry[]; role?: RoleId; action?: ActionId; at?: number; extra?: Partial<LogEntry["hidden"]> } = {}): LogEntry[] {
  const role = ROLE[opts.role ?? state.dealt[seat]];
  const steps = role.steps ?? [];
  const shape = shapeOf(state);
  const log: LogEntry[] = [];
  const where = opts.action ? stepTurns(role.id) : [];
  const due = (t: ActionId) => { if (t === opts.action) return true; if (opts.at === undefined) return false; const last = orderOf(state).map(entryAction).lastIndexOf(t); return last >= 0 && last < opts.at; };
  while (!progress.done) {
    const step = steps[progress.step];
    if (!step) { progress.done = true; break; }
    if (opts.action && !due(where[progress.step])) break;
    const entry = (ev: LogEvent, via: LogEntry["via"], extra: Partial<LogEntry> = {}): LogEntry => ({ turn, seat, role: role.id, step: step.id, via, ev, ...extra });
    const why = stepVoid(step, seat, state, progress);
    if (why) {
      // A step that does not happen is silent, unless the actor had queued something for it: then they are told.
      if (plan[step.id]) log.push(entry({ kind: "void", why: `${step.title}: did not happen, because ${why}.` }, "auto"));
      progress.step++;
      continue;
    }
    let decision: Settled | undefined, via: LogEntry["via"] = "auto", cond: LogEntry["cond"];
    if (isAuto(step)) decision = { kind: "do" };
    else {
      const src = condSource(role, step.id), seen = src ? progress.seen[src.id] : undefined;
      const journal = [...(opts.history ?? []), ...log];
      const value = varValues(role, seat, journal, progress.picks);
      const options = applicable(plan[step.id], seen, value);
      // The first decision whose variables all hold something; failing that, the last one ("otherwise"), filled in at random.
      let chosen: (typeof options)[number] | undefined;
      for (const o of options) { const d = settle(o.decision, step, seat, shape, value, rng, role.id); if (d) { decision = d; chosen = o; break; } }
      if (!chosen && options.length) { chosen = options[options.length - 1]; decision = settle(chosen.decision, step, seat, shape, value, rng, role.id, true) ?? undefined; }
      via = opts.live === step.id ? "live" : "queued";
      const branches = plan[step.id]?.branches ?? [];
      if (chosen && branches.length && (seen || branches.some(b => b.when?.length))) cond = { saw: seen ?? [], branch: chosen.branch ? chosen.branch.roles ?? [] : null, ...(chosen.branch?.when?.length ? { when: chosen.branch.when } : {}) };
      if (decision && validDecision(step, seat, shape, decision, role.id, varsFor(role, step.id))) decision = undefined;
      if (!decision) {
        if (!opts.force) break;
        decision = randomDecision(step, seat, shape, rng, role.id); via = "forced"; cond = undefined;
      }
    }
    const extra = cond ? { cond } : {};
    if (decision.kind === "skip") log.push(entry({ kind: "skip" }, via, extra));
    else {
      const history = [...(opts.history ?? []), ...log];
      const picks = decision.kind !== "pick" ? [] : decision.random ? drawTargets(step, seat, shape, decision.random, history, rng, varValues(role, seat, history, progress.picks)) : decision.targets;
      const named = decision.kind === "pick" || decision.kind === "name" ? decision.role : undefined;
      progress.picks[step.id] = picks;
      for (const e of step.effects) {
        const r = applyEffect(e, { state, seat, picks, named, progress, stepId: step.id, turn, rng, history, script: steps });
        if (r) log.push(entry(r.ev, via, { ...extra, ...(r.hidden ? { hidden: r.hidden } : {}) }));
      }
    }
    progress.step++;
  }
  // What only the result may show about where in a stack this actor stood.
  if (opts.extra) for (const e of log) e.hidden = { ...e.hidden, ...opts.extra };
  return log;
}

/** The targets of a target rule, drawn as the action resolves: uniformly among the step's legal targets, without what the rule avoids where enough are left. */
function drawTargets(step: StepDef, seat: number, shape: Shape, rule: RandomPick, history: LogEntry[], rng: Rng, value: (id: string) => VarValue): Slot[] {
  const mine = history.filter(e => e.seat === seat);
  const avoided: Slot[] = [
    ...(rule.avoid.includes("known") ? mine.flatMap(e => (e.ev.kind === "seats" ? e.ev.seats.map(i => ({ k: "p" as const, i })) : [])) : []),
    ...(rule.avoid.includes("seen") ? mine.flatMap(e => (e.ev.kind === "look" ? e.ev.slots : [])) : []),
    ...rule.avoid.flatMap(id => (id === "known" || id === "seen" ? [] : value(id).cards ?? [])),
  ];
  const legal = legalTargets(step, seat, shape), count = pickCount(step, shape);
  const free = legal.filter(t => !avoided.some(a => sameSlot(a, t))), rest = legal.filter(t => avoided.some(a => sameSlot(a, t)));
  return [...shuffle(free, rng), ...shuffle(rest, rng)].slice(0, count);
}
/** A seat's night: its own plan and progress, and for a copier, a plan per role it may become and the adopted script's progress. */
export interface NightSeat { plan: Plan; progress: Progress; adoptPlans?: Record<RoleId, Plan>; adoptProgress?: Progress }
const copies = (role: RoleId) => !!ROLE[role]?.steps?.some(s => s.effects.some(e => e.kind === "adopt"));

/** One actor of an entry: a seat acting as its dealt card, or (`as`) as the card it copied; `n` of `of` is its place among the entry's card instances. */
export interface Actor { seat: number; as?: RoleId; n: number; of: number }

/**
 * Who acts in an entry of the night order, in the order they act.
 *  - The cards that perform the action, in the order fixed at the deal (`bind`); a card in the centre acts for nobody.
 *    An unpacked copy's entry holds that one card.
 *  - Copiers that became a character performing it: with the group, for a group action; otherwise right after the
 *    original (after the last entry of the action), in the order of their copy actions in the copy phase.
 * For a read-only action the order means nothing and cannot be observed (each actor draws from its own stream).
 */
export function actorsOf(state: GameState, entry: Entry): Actor[] {
  const order = orderOf(state), action = entryAction(entry), copy = entryCopy(entry), act = NIGHT_ACTION[action];
  if (!act) return [];
  const players = state.dealt.length, bind = bindOf(state, action);
  const last = order.map(entryAction).lastIndexOf(action) === order.indexOf(entry);
  // Copiers, by the place of their copy action in the copy phase, then by its own deal order.
  const copierKey = (seat: number): number => {
    const ca = turnsOf(state.dealt[seat])[0], b = bindOf(state, ca).indexOf(seat);
    const at = order.findIndex(e => entryAction(e) === ca && (entryCopy(e) === null || entryCopy(e) === b + 1));
    return at * 1000 + b;
  };
  // A passive copy (a Turncoat's) joins only the group actions of what it became.
  const joins = (seat: number) => { const a = state.adopted[String(seat)]; return !!a && !copies(a) && turnsOf(a).includes(action) && (!state.passive?.[String(seat)] || !!act.group); };
  const copiers = !(act.group || last) ? [] : state.dealt.flatMap((_, seat) => (joins(seat) ? [{ seat, as: state.adopted[String(seat)] }] : [])).sort((x, y) => copierKey(x.seat) - copierKey(y.seat));
  const total = bind.length + state.dealt.filter((_, seat) => joins(seat)).length;
  const out: Actor[] = [];
  bind.forEach((inst, k) => { if ((copy === null || copy === k + 1) && inst < players) out.push({ seat: inst, n: k + 1, of: total }); });
  copiers.forEach((c, j) => out.push({ ...c, n: bind.length + j + 1, of: total }));
  // An action that only looks (and any group, and the copy phase, which reads the table as dealt) has no order among
  // its actors: they are listed by seat, so not even the log holds one.
  return isMutating(act) && !isCopy(act) ? out : out.sort((a, b) => a.seat - b.seat || Number(!!a.as) - Number(!!b.as));
}

/** Whether an actor's place within an entry is something to record: a mutating stack (never a group, never the copy phase) of more than one. */
const hasInstances = (action: ActionId, of: number) => of > 1 && isMutating(NIGHT_ACTION[action]) && !NIGHT_ACTION[action].group && !isCopy(NIGHT_ACTION[action]);

/** The random stream of an entry: a mirror draws from its original's (by seat, so never the same numbers), as when they shared a turn. */
const streamOf = (entry: Entry) => NIGHT_ACTION[entryAction(entry)]?.mirrors ?? entry;

/**
 * Runs everyone who acts in an entry as far as their plans go (with `force`, to the end with random moves). A copier's
 * adopted script runs with the plan it wrote for that role (`adoptPlans[role]`). `streams`, when given, hands each actor
 * a random stream of its own (by label), so nothing an actor is told depends on the order within the entry.
 */
export function runTurn(state: GameState, entry: Entry, seats: NightSeat[], turn: number, rng: Rng, history: LogEntry[], opts: { force?: boolean; streams?: (label: string) => Rng } = {}): LogEntry[] {
  const log: LogEntry[] = [];
  const action = entryAction(entry), at = orderOf(state).indexOf(entry);
  for (const a of actorsOf(state, entry)) {
    const s = seats[a.seat];
    const own = opts.streams ? opts.streams(`${streamOf(entry)}:${a.seat}${a.as ? `:${a.as}` : ""}`) : rng;
    const common = { force: opts.force, action, at, history: [...history, ...log], ...(hasInstances(action, a.of) ? { extra: { instance: { n: a.n, of: a.of } } } : {}) };
    if (a.as) log.push(...advance(state, a.seat, s.adoptPlans?.[a.as] ?? {}, (s.adoptProgress ??= freshProgress()), turn, own, { ...common, role: a.as }));
    else log.push(...advance(state, a.seat, s.plan, s.progress, turn, own, common));
  }
  return log;
}

/**
 * The whole night, resolved at once from everyone's plans: every entry of the order in force, in order, each actor
 * following its plan and getting a uniformly random legal decision wherever it left none (`via: "forced"`). A pure
 * function of the deal, the order, the plans and the streams: `streams(label)` gives the random stream of one actor in
 * one entry. Entry i is logged as turn i + 1. Copies already made during planning are simply not made again.
 */
export function resolveNight(state: GameState, seats: NightSeat[], streams: (label: string) => Rng, history: LogEntry[] = []): LogEntry[] {
  const log: LogEntry[] = [];
  orderOf(state).forEach((entry, i) => log.push(...runTurn(state, entry, seats, i + 1, streams(streamOf(entry)), [...history, ...log], { force: true, streams })));
  return log;
}

// ───────────────────────────── dawn ─────────────────────────────

/**
 * The night is over. A public mark nobody made (the Cuckoo in the centre) is made at random; if the deck holds a
 * Phoenix but no player holds one, every held Heir card becomes a Phoenix and its holder is told; if no player holds a
 * Werewolf card, every held Whelp card becomes a Werewolf and its holder is told (with the census); the bitten player is
 * told; the proclamations are published together, in random order.
 * Returns the dawn notices, each addressed to the seat it concerns (`seat: -1` for the table).
 */
export function dawn(state: GameState, deck: RoleId[], turn: number, rng: Rng): LogEntry[] {
  const log: LogEntry[] = [];
  const players = state.dealt.length;
  void deck;
  // Centre cards whose role lays a public mark (an unheld Cuckoo): the game lays it at random.
  state.dealtCenter.forEach((id, n) => {
    const e = ROLE[id]?.steps?.flatMap(x => x.effects).find(x => x.kind === "mark" && x.public);
    const inst = String(players + n);
    if (!e || e.kind !== "mark" || inst in state.marks) return;
    const seat = Math.floor(rng() * players);
    state.marks[inst] = seat;
    log.push({ turn, seat: -1, role: id, step: "dawn", via: "auto", ev: { kind: "mark", seat, label: e.label, public: true, unheld: true } });
  });
  const allInst = [...state.inst, ...state.cinst];
  if (allInst.some(i => isPhoenix(state, i)) && !state.inst.some(i => isPhoenix(state, i))) {
    state.inst.forEach((inst, seat) => {
      if (ROLE[effRole(state, inst)]?.heir !== "phoenix") return;
      state.phoenixInst.push(inst);
      log.push({ turn, seat, role: effRole(state, inst), step: "dawn", via: "auto", ev: inform(state, rng, { kind: "event", ev: { kind: "heir", role: "phoenix" } }).ev });
    });
  }
  // A Whelp's card becomes a Werewolf if no player holds one (whatever the deck holds); its holder is told, with the census.
  if (!state.inst.some(i => ROLE[effRole(state, i)]?.tags.includes("wolf"))) {
    state.inst.forEach((inst, seat) => {
      const was = effRole(state, inst);
      if (ROLE[was]?.heir !== "werewolf") return;
      (state.turned ??= {})[String(inst)] = "werewolf";
      const census = censusRoles(state, rng);
      log.push({ turn, seat, role: was, step: "dawn", via: "auto", ev: inform(state, rng, { kind: "event", ev: { kind: "heir", role: "werewolf", ...(census ? { census } : {}) } }).ev });
    });
  }
  for (const b of state.bitten) log.push({ turn, seat: b.seat, role: state.dealt[b.seat], step: "dawn", via: "auto", ev: inform(state, rng, { kind: "event", ev: { kind: "bitten", by: state.rules.biteNamesBiter ? b.by : null } }).ev });
  state.shown = [...state.shown.filter(s => !s.atDawn), ...shuffle(state.shown.filter(s => s.atDawn), rng)];
  state.dawn = true;
  return log;
}

/** The cards a Torchbearer revealed, once the night is over. */
export const visibleRevealed = (state: GameState) => (state.dawn ? state.revealed ?? [] : []);
/** The proclamations a player may see now: the ones shown at once, and the dawn ones once the night is over. */
export const visibleShown = (state: GameState) => state.shown.filter(s => !s.atDawn || state.dawn);
/** Public marks a player may see now (the egg): only after dawn. */
export function publicMarks(state: GameState): { role: RoleId; seat: number; label: string }[] {
  if (!state.dawn) return [];
  return Object.entries(state.marks).flatMap(([inst, seat]) => {
    const role = state.instRole[Number(inst)];
    const e = ROLE[role]?.steps?.flatMap(s => s.effects).find(x => x.kind === "mark" && x.public);
    return e && e.kind === "mark" ? [{ role, seat, label: e.label }] : [];
  });
}

/** The Moon-Thief's swap, as the votes lock: two seats' cards change places. */
export function daySwap(state: GameState, a: number, b: number): LogEvent {
  [state.cards[a], state.cards[b]] = [state.cards[b], state.cards[a]];
  [state.inst[a], state.inst[b]] = [state.inst[b], state.inst[a]];
  return { kind: "daySwap", a, b };
}

/** The Day Mare's question, in the discussion: do two seats' cards look to be on one team now? The Assayer's rule, but the night's distortions ended at dawn, so only a card that passes for another misleads it. */
export function dayCompare(state: GameState, seat: number, a: number, b: number): LogEvent {
  const slots: Slot[] = [{ k: "p", i: a }, { k: "p", i: b }];
  const team = (s: Slot) => { const r = cardAt(state, s); return ROLE[ROLE[state.dealt[seat]].team === "werewolf" ? r : ROLE[r].looksAs ?? r].team; };
  return { kind: "compare", slots, same: team(slots[0]) === team(slots[1]) };
}

// ───────────────────────────── day ─────────────────────────────

export interface Outcome {
  /** Weighted votes received per seat. */
  tally: number[];
  deaths: number[];
  winners: number[];
  /** The main result between the Centaurs and the Werewolves ("nobody" when neither wins). */
  winningTeam: Team | "nobody";
  headline: string;
  /** Wins and turns of fate beyond the team result, one sentence each. */
  notes: string[];
  /** The team each seat ended on, after rules that change it (bitten: Werewolf). */
  teams: Team[];
  /** One sentence per seat: why they won or lost. */
  why: string[];
  /** A Phoenix holder (or, with no Phoenix held, a Kindler under the fallback rule) was eliminated: the Pyre wins. */
  burned: boolean;
  /** Werewolf cards and Centaur-team players among the eliminated. */
  wolvesDown: number;
  centaursDown: number;
  /** The Pyre won: by a burning, or in a Kindler hunt with no Phoenix held because no Kindler fell. Absent on older outcomes (then `burned` says it). */
  pyreWon?: boolean;
  /** Set when the Centaurs were on the Kindler hunt (rule kindlerHunt, nobody on the Werewolf team): Kindlers held, and Kindlers eliminated. */
  hunt?: { held: number; down: number };
  /**
   * Per seat: how its elimination counted in the main result, or null for a seat that was not eliminated. Absent on
   * outcomes stored before it existed.
   */
  counted?: (Counted | null)[];
  /** Seats whose card a Werewolf's vote turned into a Werewolf (the Moonstruck). Absent when there are none. */
  moonstruck?: number[];
}

/**
 * How one eliminated seat counted. `as`: "werewolf" (counted as a Werewolf: a Werewolf card, or a stand-in when no
 * Werewolf card was held); "centaur" (counted as a Centaur-team card against the Centaurs, under the Blood Price);
 * "uncondemned" (a Centaur-team card that did not count: only Werewolf-team players voted for it, rule
 * bloodPriceCondemned); "centaurFree" (a Centaur-team card with the Blood Price off: costs the Centaurs nothing);
 * "kindler" (a Kindler, the Centaurs' quarry in a Kindler hunt); "ally" (on the Werewolf team but not a Werewolf: counts for neither side); "other" (Pyre or loner: neither side).
 */
export interface Counted {
  as: "werewolf" | "centaur" | "uncondemned" | "centaurFree" | "kindler" | "ally" | "other";
  /** The team the seat ended on (after a bite). */
  team: Team;
  /** Counted as a Werewolf only because no player held a Werewolf card. */
  standIn?: boolean;
  /** This seat's elimination was a burning (a Phoenix, or a Kindler under the fallback): the Pyre wins. */
  burned?: boolean;
  /** This seat held a decoy whose elimination decided the result. */
  decoy?: boolean;
  /** How it counted, in words ("counted as a Werewolf"). */
  text: string;
}

/** The count of the main result in a few words: "1 Werewolf to 1 Centaur-team card", or "Nobody was eliminated". */
export function countLine(o: Pick<Outcome, "deaths" | "wolvesDown" | "centaursDown" | "hunt">, rules: Partial<Rules> = {}): string {
  if (!o.deaths.length) return "Nobody was eliminated";
  const r = { ...DEFAULT_RULES, ...rules };
  if (o.hunt && !o.hunt.held) return `${o.deaths.length} player${o.deaths.length === 1 ? "" : "s"} eliminated`;
  const w = o.hunt ? `${o.hunt.down} Kindler${o.hunt.down === 1 ? "" : "s"}` : `${o.wolvesDown} Werewolf${o.wolvesDown === 1 ? "" : "s"}`;
  return r.bloodPrice ? `${w} to ${o.centaursDown} Centaur-team card${o.centaursDown === 1 ? "" : "s"}` : `${w} eliminated`;
}

export interface ResolveInput {
  /** Seats whose vote the game cast at random. */
  forced?: number[];
  /** Bitten seats (a single bite, a list, or none). */
  bitten?: { seat: number; by: number } | { seat: number; by: number }[] | null;
  /** Marks keyed by card instance (with `held`), or by role id (without). */
  marks?: Record<string, number>;
  /** The card instance each seat holds (GameState.inst), to find each held card's marks. */
  held?: number[];
  /** Which seats hold a Phoenix (GameState via `isPhoenix`); without it, a Phoenix-tagged card. */
  phoenix?: boolean[];
  rules?: Partial<Rules>;
}

/**
 * Counts the vote and decides the winners, by the cards players HOLD at the count (copies applied: pass
 * `heldRoles(state)` as `cards`). Order (docs/rules-reference.md section 5): day swaps must already be applied; tally;
 * teams; main result (decoy, the Kindler hunt, no Werewolf held, Blood Price); the burning (Pyre, and with the rule, its denial of the main
 * teams); loners (Cuckoo, then Oxpecker); a sentence per seat saying why.
 */
export function resolveVote(heldCards: RoleId[], votes: (number | null)[], input: ResolveInput = {}): Outcome {
  const rules = { ...DEFAULT_RULES, ...input.rules };
  const n = heldCards.length;
  // The Moonstruck: a vote from a player holding a Werewolf card turns it into a Werewolf before anything is counted.
  const moonstruck = heldCards.flatMap((r, i) => (ROLE[r].vote?.turnsWolf && votes.some((v, j) => v === i && ROLE[heldCards[j]].tags.includes("wolf")) ? [i] : []));
  const cards = heldCards.map((r, i) => (moonstruck.includes(i) ? "werewolf" : r));
  const markOf = (i: number): number | undefined => (input.marks ?? {})[input.held ? String(input.held[i]) : cards[i]];
  const phoenix = input.phoenix ?? cards.map(r => ROLE[r].tags.includes("phoenix"));
  const holdsTag = (i: number, tag: string) => (tag === "phoenix" ? phoenix[i] : ROLE[cards[i]].tags.includes(tag));
  const tally = Array<number>(n).fill(0);
  votes.forEach((v, i) => {
    if (v === null) return;
    const w = ROLE[cards[i]].vote;
    tally[v] += w?.weightAgainst && holdsTag(v, w.weightAgainst.tag) ? w.weightAgainst.weight : w?.weight ?? 1;
  });
  const top = Math.max(...tally);
  let deaths = top >= rules.eliminationVotes ? tally.flatMap((t, i) => (t === top ? [i] : [])) : [];
  const notes: string[] = moonstruck.map(i => `A Werewolf voted for seat ${i}, whose ${ROLE[heldCards[i]].name} became a Werewolf.`);
  // The Bellwether: a tie for the most votes takes only the tied seat its holder voted for (protections still apply).
  let tieBroken = false;
  if (deaths.length > 1) {
    const picked = [...new Set(votes.flatMap((v, i) => (v !== null && ROLE[cards[i]].vote?.breaksTie && deaths.includes(v) ? [v] : [])))];
    if (picked.length === 1) {
      deaths = picked;
      tieBroken = true;
      notes.push(`The vote tied, and the Bellwether's holder voted for seat ${picked[0]}, so only seat ${picked[0]} was eliminated.`);
    }
  }
  const protectedSeats = new Set(votes.flatMap((v, i) => (v !== null && ROLE[cards[i]].vote?.protectsTarget ? [v] : [])));
  const safe = (i: number) => protectedSeats.has(i) || !!ROLE[cards[i]].vote?.immune;
  const spared = deaths.length > 0 && deaths.every(safe);
  deaths = deaths.filter(d => !safe(d));
  // Everyone with the most votes was safe: the next most voted fall instead, with at least two votes
  // (unless a tie-break chose the safe player: the tie was settled, and that player lives).
  if (spared && !tieBroken) {
    const next = Math.max(0, ...tally.filter((_, i) => !safe(i)));
    if (next >= Math.max(2, rules.eliminationVotes)) deaths = tally.flatMap((t, i) => (t === next && !safe(i) ? [i] : []));
    notes.push(`Whoever had the most votes could not be eliminated${deaths.length ? ", so the next most voted fell instead" : ""}.`);
  }
  const dragged = new Set<number>(); // seats whose fall took a player down with them
  for (let i = 0; i < deaths.length; i++) {
    const d = deaths[i], v = votes[d];
    if (ROLE[cards[d]].vote?.takesTargetDown && v !== null && !deaths.includes(v) && !safe(v)) { deaths.push(v); if (ROLE[cards[v]].tags.includes("wolf")) dragged.add(d); notes.push(`${ROLE[cards[d]].name} fell and took their target down too.`); }
  }
  deaths.sort((a, b) => a - b);
  const dead = (i: number) => deaths.includes(i);

  // ── teams ──
  const bittenSeats = new Set((Array.isArray(input.bitten) ? input.bitten : input.bitten ? [input.bitten] : []).map(b => b.seat));
  const teams: Team[] = cards.map((r, i) => (bittenSeats.has(i) ? "werewolf" : ROLE[r].team));
  const seatsOf = (team: Team) => teams.flatMap((t, i) => (t === team ? [i] : []));
  const wolfCard = (i: number) => ROLE[cards[i]].tags.includes("wolf");
  const wolvesHeld = cards.some((_, i) => wolfCard(i));
  // Stand-ins: when no player holds a Werewolf card, every Werewolf-team player (a wolf ally, a bitten seat) counts as a
  // Werewolf for the result, so the Centaurs must still find the Werewolf team and the Werewolf team must still survive.
  const standIns = !wolvesHeld && teams.some(t => t === "werewolf");
  const isWolf = (i: number) => wolfCard(i) || (standIns && teams[i] === "werewolf");
  // Condemned Blood Price (rule bloodPriceCondemned): a Centaur-team death counts in C only if someone NOT on the
  // Werewolf team voted for them, so a wolf bloc cannot buy a Blood Price tie with its own votes alone.
  const condemned = (i: number) => votes.some((v, j) => v === i && teams[j] !== "werewolf");
  const uncondemned = rules.bloodPriceCondemned ? deaths.filter(i => teams[i] === "centaur" && !condemned(i)) : [];
  // Centaur-team deaths that never count in C: the Scapegoat's, and the Mule's if it took a Werewolf down with it.
  const scapegoats = deaths.filter(i => teams[i] === "centaur" && !!ROLE[cards[i]].vote?.spared);
  const paid = (i: number) => teams[i] === "centaur" && !uncondemned.includes(i) && !dragged.has(i) && !scapegoats.includes(i);
  const W = deaths.filter(isWolf).length, C = deaths.filter(paid).length;
  if (uncondemned.length) notes.push(`Only Werewolf-team players voted for ${uncondemned.length === 1 ? "one eliminated Centaur" : `${uncondemned.length} eliminated Centaurs`}, so under "Blood Price counts the condemned" ${uncondemned.length === 1 ? "that death does" : "those deaths do"} not count against the Centaurs.`);
  const winners = new Set<number>();
  const why: string[] = Array(n).fill("");
  // Names the held cards behind a Blood Price count, so the table can see why ("the Werewolf and the Rustler").
  const listCards = (seats: number[]) => {
    const count = new Map<string, number>();
    seats.forEach(i => count.set(ROLE[cards[i]].name, (count.get(ROLE[cards[i]].name) ?? 0) + 1));
    const names = [...count].map(([name, k]) => (k === 1 ? `the ${name}` : `${k} ${name} cards`));
    return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  };
  if (rules.bloodPrice && scapegoats.length) notes.push(`${listCards(scapegoats).replace(/^t/, "T")} fell, which never counts against the Centaurs.`);
  const wolfSeats = deaths.filter(isWolf), centaurSeats = deaths.filter(paid);
  // Werewolf-team cards that are not Werewolves (a Moonsage, a Stray Herder) count on neither side: say so when one fell.
  const allies = deaths.filter(i => teams[i] === "werewolf" && !isWolf(i));
  const standInNote = standIns ? "No player held a Werewolf card, so the Werewolf team's players counted as Werewolves. " : "";
  const alliesNote = rules.bloodPrice && allies.length
    ? ` (${listCards(allies).replace(/^t/, "T")} ${allies.length === 1 ? "is" : "are"} on the Werewolf team but not ${allies.length === 1 ? "a Werewolf" : "Werewolves"}, so ${allies.length === 1 ? "it counts" : "they count"} for neither side.)`
    : "";

  // The Kindler hunt (rule kindlerHunt): with nobody on the Werewolf team, the Centaurs turn on the Pyre.
  const phoenixHeld = phoenix.some(Boolean), phoenixFell = deaths.some(i => phoenix[i]);
  const isKindler = (i: number) => teams[i] === "pyre" && !phoenix[i];
  const hunting = rules.kindlerHunt && !teams.includes("werewolf") && !wolvesHeld && teams.includes("pyre");
  const kindlersHeld = cards.filter((_, i) => isKindler(i)).length, fallenKindlers = deaths.filter(isKindler), K = fallenKindlers.length;
  // With no Phoenix to burn, the hunted Kindlers win by surviving (unless the table says a Pyre without a Phoenix cannot win).
  const kindlersSurvived = hunting && !phoenixHeld && K === 0 && rules.pyreFallback === "kindler";

  // ── main result ──
  let winningTeam: Outcome["winningTeam"], headline: string, reason: string, byBloodCount = false;
  const decoy = deaths.find(i => ROLE[cards[i]].decoy && teams[i] === ROLE[cards[i]].team);
  if (decoy !== undefined) {
    winningTeam = ROLE[cards[decoy]].team;
    reason = `the ${ROLE[cards[decoy]].name} was eliminated`;
    headline = `The ${ROLE[cards[decoy]].name} was eliminated, so the Werewolf team wins${W ? ", even though a Werewolf fell too" : ""}.`;
  } else if (hunting) {
    const quarry = kindlersHeld ? "Nobody was on the Werewolf team, so the Centaurs hunted Kindlers." : "Nobody was on the Werewolf team, and there were no Kindlers to hunt.";
    winningTeam = "nobody";
    if (phoenixFell) { reason = "a Phoenix burned"; headline = `${quarry} A Phoenix burned, so the Pyre wins.`; }
    else if (!kindlersHeld) { winningTeam = "centaur"; reason = "nobody was on the Werewolf team and the Phoenix did not burn"; headline = `${quarry} The Phoenix did not burn. The Centaurs win.`; }
    else if (!K) {
      reason = "the Centaurs were hunting Kindlers and none fell";
      headline = `${quarry} No Kindler fell${kindlersSurvived ? ", and there was no Phoenix to burn: the Pyre wins by surviving." : phoenixHeld ? " and no Phoenix burned. No team wins." : ". No team wins."}`;
    } else if (rules.bloodPrice && K <= C) {
      reason = `as many Centaurs as Kindlers fell (${C} to ${K}), and the Blood Price makes that a Centaur loss`;
      if (C > K) reason = reason.replace("as many Centaurs as", "more Centaurs than");
      headline = `${quarry} A Kindler fell (${listCards(fallenKindlers)}), but at the Blood Price of ${listCards(centaurSeats)}. No team wins.`;
    } else {
      winningTeam = "centaur";
      reason = `nobody was on the Werewolf team, and ${K === 1 ? "a Kindler" : `${K} Kindlers`} fell${phoenixHeld ? " without a burning" : ""}`;
      headline = `${quarry} ${K === 1 ? "A Kindler" : `${K} Kindlers`} fell (${listCards(fallenKindlers)})${phoenixHeld ? " and no Phoenix burned" : ""}. The Centaurs win.`;
    }
  } else if (!wolvesHeld && !standIns) {
    if (!deaths.length) {
      winningTeam = "centaur"; reason = "nobody was on the Werewolf team and nobody was eliminated";
      headline = "Nobody was on the Werewolf team and nobody was eliminated. The Centaurs win.";
    } else {
      winningTeam = "nobody"; reason = "nobody was on the Werewolf team, yet someone was eliminated";
      headline = "Nobody was on the Werewolf team, and someone was eliminated anyway. No main team wins.";
    }
  } else if (rules.bloodPrice ? W > C : W > 0) {
    winningTeam = "centaur"; byBloodCount = true;
    reason = C ? `more Werewolves than Centaurs were eliminated (${W} to ${C})` : W === 1 ? "a Werewolf was eliminated" : `${W} Werewolves were eliminated`;
    if (standIns) reason = `${reason} (with no Werewolf card held, the Werewolf team's players counted as Werewolves)`;
    headline = standInNote + (C
      ? `More Werewolves than Centaurs were eliminated (${W} to ${C}: ${listCards(wolfSeats)} against ${listCards(centaurSeats)}).${alliesNote} The Centaurs win.`
      : `${W === 1 ? "A Werewolf was" : `${W} Werewolves were`} eliminated.${alliesNote} The Centaurs win.`);
  } else {
    winningTeam = "werewolf";
    if (!deaths.length) { reason = "nobody was eliminated"; headline = "Nobody was eliminated. The Werewolf team wins."; }
    else if (!W) { reason = "no Werewolf was eliminated"; headline = "No Werewolf was eliminated. The Werewolf team wins."; }
    else { reason = `as many Centaurs as Werewolves fell (${W} to ${C}), and the Blood Price makes that a Centaur loss`; headline = `${W === 1 ? "A Werewolf" : `${W} Werewolves`} fell (${listCards(wolfSeats)}), but so did ${C === 1 ? "a Centaur-team card" : `${C} Centaur-team cards`} (${listCards(centaurSeats)}), ${W} to ${C}.${alliesNote} The Werewolf team wins under the Blood Price.`; }
    if (standIns) { reason = `${reason} (with no Werewolf card held, the Werewolf team's players counted as Werewolves)`; headline = standInNote + headline; }
  }

  // ── the burning ──
  const burned = phoenixHeld ? phoenixFell : !hunting && rules.pyreFallback === "kindler" && deaths.some(i => teams[i] === "pyre");
  const pyreWon = burned || kindlersSurvived;
  if (hunting) { /* the hunt's result above already accounts for a burning */ }
  else if (burned && rules.burningDeniesWolves && !(winningTeam === "centaur" && byBloodCount)) {
    reason = `${reason}, but a burning denied it`;
    headline = `${dropWinClause(headline)} A Phoenix burned, so the Pyre wins and ${winningTeam === "werewolf" ? "the Werewolf team is denied" : "no main team wins"}.`;
    winningTeam = "nobody";
  } else if (burned) headline = `${headline} A Phoenix burned: the Pyre wins too.`;
  // Rule kindlerDeathVoids: with a Phoenix held, eliminating a non-Phoenix Pyre card (and no Werewolf) is not a free
  // wolf win: no main team wins (and the Pyre does not either: there was no burning).
  if (rules.kindlerDeathVoids && !burned && phoenixHeld && winningTeam === "werewolf" && W === 0 && deaths.some(i => teams[i] === "pyre" && !phoenix[i])) {
    reason = `${reason}, but a Kindler of the Pyre fell, which under this table's rule voids the result`;
    headline = `${dropWinClause(headline)} A Kindler of the Pyre was eliminated: under this table's rule no main team wins.`;
    winningTeam = "nobody";
  }
  if (winningTeam === "centaur" || winningTeam === "werewolf") {
    seatsOf(winningTeam).forEach(i => winners.add(i));
  }
  if (pyreWon) seatsOf("pyre").forEach(i => winners.add(i));
  const pyreReason = burned
    ? phoenixHeld ? "a player holding a Phoenix was eliminated (a burning)" : "no player held a Phoenix and a Kindler was eliminated (the fallback burning)"
    : phoenixHeld ? "no player holding a Phoenix was eliminated"
    : kindlersSurvived ? "nobody was on the Werewolf team, no player held a Phoenix, and no Kindler was eliminated"
    : hunting && K ? "a Kindler was eliminated with no Phoenix held, in a Kindler hunt" : rules.pyreFallback === "kindler" ? "no player held a Phoenix and no Kindler was eliminated" : "no player held a Phoenix";

  // ── loners ──
  for (let i = 0; i < n; i++) {
    if (teams[i] !== "loner" || ROLE[cards[i]].win !== "markEliminated") continue;
    const m = markOf(i), name = ROLE[cards[i]].name;
    if (m === undefined) why[i] = `held the ${name}, which marked nobody, so lost`;
    else if (dead(i)) why[i] = `held the ${name} and lost, because they were eliminated themselves`;
    else if (!dead(m)) why[i] = `held the ${name} and lost, because the marked seat ${m} was not eliminated`;
    else { winners.add(i); why[i] = `held the ${name} and won, because the marked seat ${m} was eliminated and they were not`; }
  }
  for (let i = 0; i < n; i++) {
    if (teams[i] !== "loner") continue;
    const win = ROLE[cards[i]].win, name = ROLE[cards[i]].name;
    if (win === "eliminated") {
      if (dead(i)) { winners.add(i); why[i] = `held the ${name} and won, because they were eliminated`; }
      else why[i] = `held the ${name} and lost, because they were not eliminated`;
    } else if (win === "drawsVotes") {
      const against = votes.filter(v => v === i).length;
      if (dead(i)) why[i] = `held the ${name} and lost, because they were eliminated`;
      else if (against < 2) why[i] = `held the ${name} and lost, because only ${against === 1 ? "one player" : "nobody"} voted for them (it needs two)`;
      else { winners.add(i); why[i] = `held the ${name} and won, because ${against} players voted for them and they survived`; }
    }
  }
  for (let i = 0; i < n; i++) {
    if (teams[i] !== "loner" || ROLE[cards[i]].win !== "markWins") continue;
    const host = markOf(i), name = ROLE[cards[i]].name;
    if (host === undefined || host === i) why[i] = `held the ${name}, bonded to ${host === i ? "their own seat" : "nobody"}, so lost`;
    else if (winners.has(host)) { winners.add(i); why[i] = `held the ${name} and won with the seat it bonded to (seat ${host}), which won`; }
    else why[i] = `held the ${name} and lost with the seat it bonded to (seat ${host}), which lost`;
  }

  // ── why, for everyone else ──
  const teamWord: Record<Team, string> = { centaur: "the Centaur team", werewolf: "the Werewolf team", pyre: "the Pyre", loner: "no team" };
  for (let i = 0; i < n; i++) {
    if (!why[i]) {
      const t = teams[i], on = moonstruck.includes(i) ? `held the ${ROLE[heldCards[i]].name}, which a Werewolf's vote made a Werewolf, so played for ${teamWord[t]}` : bittenSeats.has(i) ? `was bitten, so played for ${teamWord[t]}` : `held the ${ROLE[cards[i]].name}, on ${teamWord[t]}`;
      if (t === "pyre") why[i] = `${on}, which ${pyreWon ? "won" : "lost"} because ${pyreReason}`;
      else if (winningTeam === "nobody") why[i] = `${on}, and no main team won because ${reason}`;
      else if (t === winningTeam) why[i] = `${on}, which won because ${reason}`;
      else why[i] = `${on}, which lost because ${reason}`;
    }
    why[i] = `${winners.has(i) ? "Won" : "Lost"}: ${why[i]}.`;
  }
  for (let i = 0; i < n; i++) if (teams[i] === "loner" && winners.has(i)) notes.push(`Seat ${i} won as the ${ROLE[cards[i]].name}.`);
  // ── how each elimination counted ──
  const counted: (Counted | null)[] = cards.map((r, i) => {
    if (!dead(i)) return null;
    const team = teams[i], c: Counted = { as: "other", team, text: "" };
    if (isWolf(i)) {
      c.as = "werewolf";
      if (!wolfCard(i)) { c.standIn = true; c.text = "counted as a Werewolf (no player held a Werewolf card, so the Werewolf team stood in)"; }
      else c.text = "counted as a Werewolf";
    } else if (team === "werewolf") { c.as = "ally"; c.text = "counted for neither side (Werewolf team, not a Werewolf)"; }
    else if (team === "centaur") {
      if (scapegoats.includes(i) && rules.bloodPrice) { c.as = "uncondemned"; c.text = "not counted: the Scapegoat falls without a Blood Price"; }
      else if (uncondemned.includes(i)) { c.as = "uncondemned"; c.text = "not counted: only Werewolf-team players voted for them (Blood Price counts the condemned)"; }
      else if (dragged.has(i)) { c.as = "centaurFree"; c.text = "a Centaur-team card that took a Werewolf down with it: it does not count against the Centaurs"; }
      else if (hunting && !kindlersHeld) { c.as = rules.bloodPrice ? "centaur" : "centaurFree"; c.text = "a Centaur-team card: with no Kindlers to hunt, all that mattered was the Phoenix not burning"; }
      else if (rules.bloodPrice) { c.as = "centaur"; c.text = "counted as a Centaur-team card (the Blood Price)"; }
      else { c.as = "centaurFree"; c.text = "a Centaur-team card: with the Blood Price off, it does not count against the Centaurs"; }
    } else if (hunting && isKindler(i)) { c.as = "kindler"; c.text = "counted as a Kindler, the Centaurs' quarry with no Werewolf team at the table"; }
    else c.text = `counted for neither side (${team === "pyre" ? "the Pyre" : "no team"})`;
    if (decoy === i) { c.decoy = true; c.text = `${c.text}; the ${ROLE[r].name} is a decoy, and its elimination decided the result`; }
    if (burned && (phoenixHeld ? phoenix[i] : team === "pyre")) { c.burned = true; c.text = `${c.text}; ${phoenixHeld ? "a Phoenix" : "a Kindler (no Phoenix held)"} burned, so the Pyre wins`; }
    return c;
  });
  return { tally, deaths, winners: [...winners].sort((a, b) => a - b), winningTeam, headline, notes, teams, why, burned, wolvesDown: W, centaursDown: C, pyreWon, ...(hunting ? { hunt: { held: kindlersHeld, down: K } } : {}), ...(moonstruck.length ? { moonstruck } : {}), counted };
}

/** Deck checks for the lobby: the count, each role's copy limit, and the deck rules of the roster and table rules. */
export function deckProblem(deck: RoleId[], players: number, center: number, rules: Partial<Rules> = {}, mustDeal?: MustDeal | null): string | null {
  const r = { ...DEFAULT_RULES, ...rules };
  if (players < 3) return `Needs 3 players (${players} seated).`;
  if (center < CENTER_MIN || center > CENTER_MAX) return `The centre holds ${CENTER_MIN} to ${CENTER_MAX} cards.`;
  const need = players + center;
  if (deck.length !== need) return `The deck needs ${need} cards: ${players} players and ${center} in the centre (it has ${deck.length}).`;
  for (const id of new Set(deck)) {
    if (!ROLE[id]) return `Unknown role ${id}.`;
    if (deck.filter(x => x === id).length > ROLE[id].max) return `Too many copies of ${ROLE[id].name}.`;
  }
  // A card that passes for another is found out by the first look unless the other could be there.
  if (deck.includes("blinkered") && !deck.includes("sage")) return "A Blinkered Sage needs a Sage in the deck: it looks like one.";
  if (deck.includes("palefoal") && !deck.includes("centaur")) return "A Pale Foal needs a Foal in the deck: it looks like one.";
  // The evidence amendment: every public artefact the game vouches for must be one a defector could have made, so each
  // card that publishes one comes with a card that forges it, and nothing in the timing tells the two apart.
  const proclaims = deck.some(id => ROLE[id].steps?.some(st => st.effects.some(e => e.kind === "announce")));
  if (deck.includes("forger") && !proclaims) return "A Forger needs a Herald (or a Pale Herald) in the deck.";
  if (proclaims && !deck.includes("forger")) return "A Herald needs a Forger in the deck: every proclamation must be one a Forger could have made.";
  if ((proclaims || deck.includes("forger")) && !r.dawnProclamations) return "Proclamations need the \"Proclamations at dawn\" rule: otherwise the timing tells a forgery from a real one.";
  if (deck.some(id => ROLE[id].chat === "forge" && !["signet", "notary"].some(x => deck.includes(x)))) return "A card that forges seals (Counterfeiter, False Witness) needs a Signet or a Notary in the deck: there must be a seal to forge.";
  if (deck.some(id => ROLE[id].chat === "signed" || ROLE[id].chat === "report") && !deck.some(id => ROLE[id].chat === "forge")) return "A Signet or a Notary needs a card that forges seals (Counterfeiter or False Witness) in the deck: every seal must be one a defector could have made.";
  if (r.daySwap && deck.some(id => ROLE[id].dayPower === "swap") && players < r.thiefMinPlayers) return `The Moon-Thief needs ${r.thiefMinPlayers} or more players at this table (the "Moon-Thief table size" rule).`;
  if (centreNeeds(deck).some(id => !deck.includes(id))) return "A Sire needs a Werewolf card in the deck: one is always dealt to the centre for it to give away.";
  if (!requirementsFit(deck, requiredCards(deck, mustDeal))) return "The Sire keeps one Werewolf card in the centre, so the required Werewolf cannot also be dealt to a player: add another Werewolf, or clear that requirement.";
  const crowded = r.mixedCentre ? mixedCentreProblem(deck, players, requiredCards(deck, mustDeal)) : null;
  if (crowded) return crowded;
  const required = requiredCards(deck, mustDeal).length;
  if (required > players) return `${players} players cannot hold a required card from each of ${required} teams: clear one team's required cards.`;
  return null;
}

/** The pack-covers assignment (rule packCovers): pack seats in seat order, each given a distinct Centaur-team role dealt to the centre and to no player, or null when there are fewer such roles than pack seats. Deterministic in the deal. */
export function packCovers(state: GameState): { seat: number; role: RoleId | null }[] {
  const pack = state.dealt.flatMap((r, i) => (ROLE[r].tags.includes("pack") ? [i] : []));
  // Only roles with NO copy in any player's hand: a claim no honest player can contest by holding the card.
  const pool = [...new Set(state.dealtCenter.filter(r => ROLE[r].team === "centaur" && !state.dealt.includes(r)))].sort();
  const offset = pool.length ? pack.reduce((a, i) => a + i, 0) % pool.length : 0;
  return pack.map((seat, k) => ({ seat, role: k < pool.length ? pool[(offset + k) % pool.length] : null }));
}

/** The roles a copier may become, as shown to it before it copies: every distinct role of the DECK except its own, in deck order. Never derived from the deal (that would leak the centre). */
export function copierOptions(deck: RoleId[], self: RoleId): RoleId[] {
  return [...new Set(deck)].filter(r => r !== self);
}

/**
 * A headline without its closing "who wins" clause, so a later rule (a burning, a Kindler's fall) can give its own.
 * Covers "... The Centaurs win." and "...: under the Blood Price the Werewolf team wins." (which a plain
 * "Werewolf team wins" strip left as "...under the Blood Price the A Phoenix burned...").
 */
function dropWinClause(headline: string): string {
  const cut = headline.replace(/(:? under the Blood Price)? ([Tt]he )?(Werewolf team|Centaurs) wins?( [^.]*)?\.$/, "");
  return /[.!?]$/.test(cut) ? cut : `${cut}.`;
}
