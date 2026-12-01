/**
 * The order of the night: which actions take a turn for a deck, in what order, and what an order costs.
 *
 *  - WHO performs WHAT WHEN: a character lists the actions it performs (`RoleDef.night`); an action with a turn of its
 *    own is performed in that turn, a rider in the turn it rides with (shared/nightActions.ts). `stepTurns` gives, for
 *    every step of a character's script, the turn it is performed in.
 *  - THE DEFAULT ORDER is derived, not written down: every action declares a phase and constraints against named
 *    actions, ORDER_RULES below adds the constraints that hold between whole classes of action (derived from their
 *    effects and performers), and `defaultOrder` is a stable topological sort of the actions in a deck over all of
 *    them. Tie-break, documented and tested: the earliest phase first, then the order of declaration in NIGHT_ACTIONS.
 *  - A TABLE'S OWN ORDER is a list of action ids (a room setting). `nightSchedule` turns it into the order in force:
 *    ids that are unknown or not in the deck are ignored, and an action of the deck that the list leaves out takes its
 *    default place (just before the first listed action that follows it by default).
 *  - VALIDATE, DO NOT FORBID: `orderIssues` names the consequence of every constraint an order breaks. Only a `block`
 *    issue (an order the engine cannot carry out) refuses the order.
 */
import { NIGHT_ACTION, NIGHT_ACTIONS, phaseRank, TURN_ACTIONS, type ActionId, type NightAction } from "./nightActions";
import { ROLE, ROLES, type Effect, type RoleDef, type RoleId } from "./roles";

// ───────────────────────────── who performs what, when ─────────────────────────────

const turnsCache = new Map<RoleId, { steps: ActionId[]; turns: ActionId[] }>();
function partsOf(role: RoleId): { steps: ActionId[]; turns: ActionId[] } {
  let hit = turnsCache.get(role);
  if (hit) return hit;
  const steps: ActionId[] = [], turns: ActionId[] = [];
  let current: ActionId | null = null, waiting = 0;
  for (const id of ROLE[role]?.night ?? []) {
    const a = NIGHT_ACTION[id];
    const turn: ActionId | null = a.rides === undefined ? id : a.rides === true ? current : a.rides;
    if (turn === null) { waiting += a.steps.length; continue; } // a rider listed first: it waits for the performer's turn
    current = turn;
    if (!turns.includes(turn)) turns.push(turn);
    for (let k = 0; k < waiting + a.steps.length; k++) steps.push(turn);
    waiting = 0;
  }
  hit = { steps, turns };
  turnsCache.set(role, hit);
  return hit;
}
/** For each step of a character's script (`RoleDef.steps`), the turn (an action id) it is performed in. */
export const stepTurns = (role: RoleId): ActionId[] => partsOf(role).steps;
/** The turns a character acts in, in the order it lists them. Empty for a character that sleeps through the night. */
export const turnsOf = (role: RoleId): ActionId[] => partsOf(role).turns;
/** The first (today, for every character: the only) turn a character acts in. */
export const turnKey = (role: RoleId): ActionId | undefined => turnsOf(role)[0];

/** The characters that act in a turn (its own action or a rider performed in it), in roster order; with `deck`, only those in it. */
export function performersOf(turn: ActionId, deck?: RoleId[]): RoleId[] {
  return ROLES.filter(r => turnsOf(r.id).includes(turn) && (!deck || deck.includes(r.id))).map(r => r.id);
}
/** The characters that reference an action (turn or rider) at all. */
export const charactersOf = (action: ActionId, deck?: RoleId[]): RoleId[] => ROLES.filter(r => r.night?.includes(action) && (!deck || deck.includes(r.id))).map(r => r.id);
/** The riders performed inside a turn by characters of the deck, in declaration order. */
export function ridersIn(turn: ActionId, deck: RoleId[]): NightAction[] {
  const roles = performersOf(turn, deck);
  return NIGHT_ACTIONS.filter(a => a.rides !== undefined && roles.some(r => ROLE[r].night!.includes(a.id)));
}

/** The actions that take a turn for a deck, in declaration order: one per turn any character of the deck acts in, held or not. */
export function turnsInDeck(deck: RoleId[]): ActionId[] {
  const present = new Set(deck.flatMap(r => turnsOf(r)));
  return TURN_ACTIONS.filter(a => present.has(a.id)).map(a => a.id);
}

// ───────────────────────────── constraints ─────────────────────────────

/** A turn as the rules below see it: its action, and what each character of the deck does in it. */
interface TurnInfo { action: NightAction; parts: { role: RoleDef; effects: Effect[] }[]; effects: Effect[] }
function turnInfo(turn: ActionId, deck: RoleId[]): TurnInfo {
  const parts = performersOf(turn, deck).map(id => {
    const where = stepTurns(id);
    return { role: ROLE[id], effects: (ROLE[id].steps ?? []).filter((_, i) => where[i] === turn).flatMap(s => s.effects) };
  });
  return { action: NIGHT_ACTION[turn], parts, effects: parts.flatMap(p => p.effects) };
}
const has = (t: TurnInfo, ...kinds: Effect["kind"][]) => t.effects.some(e => kinds.includes(e.kind));
const moves = (t: TurnInfo) => has(t, "swap", "rotate");
/** A look a disguise can fool: a card look or a proclamation by a character that is not on the Werewolf team (theirs see the truth). */
const foolable = (t: TurnInfo) => t.action.phase !== "copy" && t.parts.some(p => p.role.team !== "werewolf" && p.effects.some(e => e.kind === "look" || e.kind === "announce"));
/** A turn an Eavesdropper could name a performer of: a night character outside the pack acts in it. */
const overhearable = (t: TurnInfo) => t.parts.some(p => !p.role.tags.includes("pack"));

/**
 * A constraint between two classes of turn: every `first` turn is meant to come before every `then` turn. `why` is the
 * consequence of an order where one `first` turn (named) comes after some `then` turns (named, as a list).
 */
export interface OrderRule {
  id: string;
  level: "warn" | "block";
  /** The rule in a sentence, for the docs and the rules text. */
  says: string;
  first(t: TurnInfo): boolean;
  then(t: TurnInfo): boolean;
  why(first: string, then: string): string;
}
export const ORDER_RULES: OrderRule[] = [
  {
    id: "copy-first", level: "block", says: "Copies come before every other action.",
    first: t => t.action.phase === "copy", then: t => t.action.phase !== "copy",
    why: (copy, missed) => `${copy} would come after ${missed}. A copier performs its copied role's action in that action's own turn, and that turn would already be over, so the copy could never be performed.`,
  },
  {
    id: "disguise-before-looks", level: "warn", says: "Disguises and distortions are cast before the looks they are meant to fool.",
    first: t => has(t, "distort"), then: foolable,
    why: (cast, looks) => `${looks} would look before ${cast} casts its disguise, so ${cast} could never fool ${looks.includes(" and ") || looks.includes(" more") ? "those looks" : "that look"}.`,
  },
  {
    id: "looks-before-moves", level: "warn", says: "Looks read the cards as dealt, before the steals and swaps.",
    first: t => t.action.phase === "look", then: t => t.action.phase === "move" || t.action.phase === "late",
    why: (look, movers) => `${look} would come after ${movers}: it would see cards that have already been moved, not the cards as they were dealt.`,
  },
  {
    id: "moves-before-aftermath", level: "warn", says: "Reads of the table as the movers left it come after the steals and swaps.",
    first: t => t.action.phase === "move", then: t => t.action.phase === "aftermath",
    why: (mover, reads) => `${reads} would come before ${mover}: meant to see the cards after they have moved, it would miss that move.`,
  },
  {
    id: "moves-before-late", level: "warn", says: "The late mover moves after the other steals and swaps.",
    first: t => t.action.phase === "move", then: t => t.action.phase === "late",
    why: (mover, late) => `${late} is meant to be the last move of the night, but ${mover} would still move cards after it.`,
  },
  {
    id: "moves-before-watch", level: "warn", says: "The watch comes after every move it could notice.",
    first: moves, then: t => has(t, "learnMoved"),
    why: (mover, watch) => `${watch} would come before ${mover}, and would not notice the cards it moves.`,
  },
  {
    id: "night-before-listen", level: "warn", says: "An overheard copy comes after everything it could copy.",
    first: overhearable, then: t => has(t, "overhear"),
    why: (heard, listen) => `${listen} copies only what has already happened: placed before ${heard}, it would hear nothing of it.`,
  },
  {
    id: "moves-before-bite", level: "warn", says: "The bite comes after the cards have stopped moving.",
    first: moves, then: t => has(t, "bite"),
    why: (mover, bite) => `${bite} binds to a seat, on the card seen there at that moment: ${mover} could move that card away afterwards, so the bitten player may not hold the card the biter saw.`,
  },
];

/** Every "a is meant to come before b" pair among the turns of a deck, with the constraint that says so. */
interface Edge { first: ActionId; then: ActionId; level: "warn" | "block"; rule: string; text: (first: string, then: string) => string }
function edges(present: ActionId[], deck: RoleId[]): Edge[] {
  const info = new Map(present.map(t => [t, turnInfo(t, deck)]));
  const out: Edge[] = [];
  for (const rule of ORDER_RULES) for (const a of present) {
    if (!rule.first(info.get(a)!)) continue;
    for (const b of present) if (b !== a && rule.then(info.get(b)!) && !(rule.then(info.get(a)!) && rule.first(info.get(b)!))) out.push({ first: a, then: b, level: rule.level, rule: rule.id, text: rule.why });
  }
  for (const id of present) {
    const a = NIGHT_ACTION[id];
    for (const l of a.after ?? []) if (present.includes(l.action)) out.push({ first: l.action, then: id, level: l.level, rule: `${id}-after-${l.action}`, text: () => l.why });
    for (const l of a.before ?? []) if (present.includes(l.action)) out.push({ first: id, then: l.action, level: l.level, rule: `${id}-before-${l.action}`, text: () => l.why });
  }
  return out;
}

// ───────────────────────────── the default order ─────────────────────────────

const declared = new Map(TURN_ACTIONS.map((a, i) => [a.id, i]));
/** The tie-break of the default order: the earliest phase, then the earliest declaration. */
const priority = (id: ActionId) => phaseRank(NIGHT_ACTION[id].phase) * 1000 + declared.get(id)!;

/**
 * The default order of the night for a deck: a stable topological sort of its turns over every declared constraint
 * (ORDER_RULES and the actions' own `after` / `before`). Among the turns free to go next, the one with the earliest
 * phase goes first, then the one declared first in NIGHT_ACTIONS. If constraints ever contradict each other (a cycle),
 * the same tie-break picks among what is left, so the result is always deterministic.
 */
export function defaultOrder(deck: RoleId[]): ActionId[] {
  const present = turnsInDeck(deck);
  const before = new Map<ActionId, Set<ActionId>>(present.map(t => [t, new Set()]));
  for (const e of edges(present, deck)) before.get(e.then)!.add(e.first);
  const left = new Set(present), out: ActionId[] = [];
  while (left.size) {
    const all = [...left].sort((a, b) => priority(a) - priority(b));
    const next = all.find(t => ![...before.get(t)!].some(p => left.has(p))) ?? all[0];
    out.push(next);
    left.delete(next);
  }
  return out;
}

// ───────────────────────────── a table's own order ─────────────────────────────

/**
 * The order in force for a deck, given the table's own order (a list of action ids, or none). Unknown ids, riders,
 * repeats and actions not in the deck are ignored; an action of the deck the list leaves out goes just before the
 * first listed action that follows it in the default order, or last if none does.
 */
export function nightSchedule(deck: RoleId[], custom?: readonly ActionId[] | null): ActionId[] {
  const base = defaultOrder(deck);
  if (!custom?.length) return base;
  const out = [...new Set(custom)].filter(id => base.includes(id));
  for (const id of base) {
    if (out.includes(id)) continue;
    const later = new Set(base.slice(base.indexOf(id) + 1));
    const at = out.findIndex(x => later.has(x));
    out.splice(at < 0 ? out.length : at, 0, id);
  }
  return out;
}
export const sameOrder = (a: readonly ActionId[], b: readonly ActionId[]) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Whether a table's own order changes nothing for this deck. */
export const isDefaultOrder = (deck: RoleId[], custom?: readonly ActionId[] | null) => sameOrder(nightSchedule(deck, custom), defaultOrder(deck));
/** An order with one action moved to a position (counted from 1). */
export function moveInOrder(order: readonly ActionId[], action: ActionId, position: number): ActionId[] {
  const out = order.filter(x => x !== action);
  out.splice(Math.max(0, Math.min(out.length, position - 1)), 0, action);
  return out;
}

/** One broken constraint of an order: shown at `at` (the action that comes too late), about `others` (the ones before it that it was meant to precede). */
export interface OrderIssue { rule: string; level: "warn" | "block"; at: ActionId; others: ActionId[]; text: string }

const quoted = (ids: ActionId[]) => {
  const names = ids.map(id => `"${NIGHT_ACTION[id].name}"`);
  if (names.length > 3) return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
};

/** Every constraint an order breaks for a deck, one issue per constraint and late action, blocking ones first. */
export function orderIssues(deck: RoleId[], order: readonly ActionId[]): OrderIssue[] {
  const present = turnsInDeck(deck).filter(t => order.includes(t));
  const pos = new Map(order.map((t, i) => [t, i]));
  const groups = new Map<string, { e: Edge; others: ActionId[] }>();
  for (const e of edges(present, deck)) {
    if (pos.get(e.first)! < pos.get(e.then)!) continue;
    const key = `${e.rule}|${e.first}`;
    const g = groups.get(key) ?? { e, others: [] };
    g.others.push(e.then);
    groups.set(key, g);
  }
  return [...groups.values()]
    .map(({ e, others }) => ({ rule: e.rule, level: e.level, at: e.first, others: others.sort((a, b) => pos.get(a)! - pos.get(b)!), text: e.text(quoted([e.first]), quoted(others)) }))
    .sort((a, b) => (a.level === b.level ? pos.get(a.at)! - pos.get(b.at)! : a.level === "block" ? -1 : 1));
}

/** Why the engine cannot run a deck in this order, or null: the first blocking issue. */
export function nightOrderProblem(deck: RoleId[], custom?: readonly ActionId[] | null): string | null {
  if (!custom?.length) return null;
  const block = orderIssues(deck, nightSchedule(deck, custom)).find(i => i.level === "block");
  return block ? `The night order cannot be played: ${block.text} Move the copies first, or reset the night order.` : null;
}

/** The order in force as rows for a list or a rules text: each turn, who performs it in this deck, what rides in it, and what its place costs. */
export function describeOrder(deck: RoleId[], custom?: readonly ActionId[] | null) {
  const order = nightSchedule(deck, custom), base = defaultOrder(deck), issues = orderIssues(deck, order);
  return {
    order, isDefault: sameOrder(order, base), default: base, issues,
    turns: order.map((id, i) => ({
      position: i + 1, action: NIGHT_ACTION[id], performers: performersOf(id, deck), riders: ridersIn(id, deck),
      defaultPosition: base.indexOf(id) + 1, issues: issues.filter(x => x.at === id),
    })),
  };
}
