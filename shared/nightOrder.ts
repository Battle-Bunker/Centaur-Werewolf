/**
 * The order of the night: which actions a deck has, in what order they resolve, and what an order costs.
 *
 *  - WHO performs WHAT: a character lists the actions it performs (`RoleDef.night`); every action has one entry in the
 *    order. `stepTurns` gives, for every step of a character's script, the action it belongs to.
 *  - ENTRIES. The order is a list of entries. An entry is an action id (the whole action: a group action, or the stack
 *    of every copy of it in the deck), or `"<action>#<k>"`: copy k of a stack the host has unpacked, with a place of
 *    its own. Which card is copy k is fixed at the deal (shared/engine.ts `GameState.bind`) and never shown as a number.
 *  - THE DEFAULT ORDER is derived, not written down: every action declares a phase and constraints against named
 *    actions, ORDER_RULES below adds the constraints that hold between whole classes of action (derived from their
 *    effects and performers), and `defaultOrder` is a stable topological sort of the actions in a deck over all of
 *    them. Tie-break, documented and tested: the earliest phase first, then the order of declaration in NIGHT_ACTIONS.
 *    By default every stack is stacked.
 *  - A TABLE'S OWN ORDER is a list of entries (the room setting `nightOrder`). `nightSchedule` turns it into the order
 *    in force: entries that are unknown or not in the deck are ignored, and an action of the deck that the list leaves
 *    out takes its default place (just before the first listed entry whose action follows it by default).
 *  - VALIDATE, DO NOT FORBID: `orderIssues` names the consequence of every constraint an order breaks. Only a `block`
 *    issue refuses the order: the copy phase must hold every copy action and nothing else.
 */
import { isCopy, isMutating, NIGHT_ACTION, phaseRank, TURN_ACTIONS, type ActionId, type NightAction } from "./nightActions";
import { ROLE, ROLES, type Effect, type RoleDef, type RoleId } from "./roles";

// ───────────────────────────── who performs what ─────────────────────────────

const turnsCache = new Map<RoleId, { steps: ActionId[]; turns: ActionId[] }>();
function partsOf(role: RoleId): { steps: ActionId[]; turns: ActionId[] } {
  let hit = turnsCache.get(role);
  if (hit) return hit;
  const night = ROLE[role]?.night ?? [];
  hit = { steps: night.flatMap(id => NIGHT_ACTION[id].steps.map(() => id)), turns: [...new Set(night)] };
  turnsCache.set(role, hit);
  return hit;
}
/** For each step of a character's script (`RoleDef.steps`), the action it belongs to. */
export const stepTurns = (role: RoleId): ActionId[] => partsOf(role).steps;
/** The actions a character performs, in the order it lists them. Empty for a character that sleeps through the night. */
export const turnsOf = (role: RoleId): ActionId[] => partsOf(role).turns;
/** The first action a character performs. */
export const turnKey = (role: RoleId): ActionId | undefined => turnsOf(role)[0];
/** A character's own (non-group) actions. */
export const ownActions = (role: RoleId): ActionId[] => turnsOf(role).filter(a => !NIGHT_ACTION[a].group);

/** The characters that perform an action, in roster order; with `deck`, only those in it. */
export function performersOf(action: ActionId, deck?: RoleId[]): RoleId[] {
  return ROLES.filter(r => r.night?.includes(action) && (!deck || deck.includes(r.id))).map(r => r.id);
}
export const charactersOf = performersOf;
/** How many cards of a deck perform an action: the size of its stack (or of its group). */
export const copiesOf = (action: ActionId, deck: RoleId[]): number => deck.filter(r => ROLE[r]?.night?.includes(action)).length;

/** The actions a deck has, in declaration order: one per action any card of the deck performs, held or not. */
export function turnsInDeck(deck: RoleId[]): ActionId[] {
  const present = new Set(deck.flatMap(r => turnsOf(r)));
  return TURN_ACTIONS.filter(a => present.has(a.id)).map(a => a.id);
}

// ───────────────────────────── entries ─────────────────────────────

/** An entry of the order: an action id, or `"<action>#<k>"` for copy k (from 1) of an unpacked stack. */
export type Entry = string;
export const entryAction = (e: Entry): ActionId => e.split("#")[0];
/** The copy an entry is (from 1), or null for a whole action. */
export const entryCopy = (e: Entry): number | null => { const k = Number(e.split("#")[1]); return Number.isInteger(k) && k > 0 ? k : null; };
const copyEntry = (action: ActionId, k: number): Entry => `${action}#${k}`;
/** Whether an action's entry can be unpacked in a deck: an ordinary action several cards perform. */
export const canUnpack = (action: ActionId, deck: RoleId[]) => !!NIGHT_ACTION[action] && !NIGHT_ACTION[action].group && copiesOf(action, deck) > 1;

// ───────────────────────────── constraints ─────────────────────────────

/** An action as the rules below see it: what each character of the deck does in it. */
interface TurnInfo { action: NightAction; parts: { role: RoleDef; effects: Effect[] }[]; effects: Effect[] }
function turnInfo(turn: ActionId, deck: RoleId[]): TurnInfo {
  const effects = NIGHT_ACTION[turn].steps.flatMap(s => s.effects);
  const parts = performersOf(turn, deck).map(id => ({ role: ROLE[id], effects }));
  return { action: NIGHT_ACTION[turn], parts, effects };
}
const has = (t: TurnInfo, ...kinds: Effect["kind"][]) => t.effects.some(e => kinds.includes(e.kind));
const moves = (t: TurnInfo) => has(t, "swap", "swapIn", "rotate");
/** A look a disguise can fool: a card look or a proclamation by a character that is not on the Werewolf team (theirs see the truth). */
const foolable = (t: TurnInfo) => !isCopy(t.action) && has(t, "look", "lookDealt", "announce") && t.parts.some(p => p.role.team !== "werewolf");
/** An action an Eavesdropper could name a performer of: a night character outside the pack performs it. */
const overhearable = (t: TurnInfo) => t.parts.some(p => !p.role.tags.includes("pack"));

/**
 * A constraint between two classes of action: every `first` action is meant to come before every `then` action. `why`
 * is the consequence of an order where one `first` action (named) comes after some `then` actions (named, as a list).
 * `pair`, when given, narrows the rule to pairs it accepts.
 */
export interface OrderRule {
  id: string;
  level: "warn" | "block";
  /** The rule in a sentence, for the docs and the rules text. */
  says: string;
  first(t: TurnInfo): boolean;
  then(t: TurnInfo): boolean;
  pair?(first: TurnInfo, then: TurnInfo): boolean;
  why(first: string, then: string): string;
}
export const ORDER_RULES: OrderRule[] = [
  {
    id: "copy-first", level: "block", says: "The copy phase opens the night: it holds every copy action and nothing else.",
    first: t => isCopy(t.action), then: t => !isCopy(t.action),
    why: (copy, other) => `${copy} would come after ${other}. Copies are made in the copy phase, before anything on the table has changed and while everyone is still planning, so nothing else may come before a copy.`,
  },
  {
    id: "group-first", level: "warn", says: "A group wakes before its members act on their own.",
    first: t => !!t.action.group, then: t => !t.action.group,
    pair: (g, own) => own.parts.some(p => p.role.night!.includes(g.action.id)),
    why: (group, own) => `${own} would come before ${group}: its performers would act before they know who is with them, so a rule such as "anyone not in my group" would have nobody to leave out.`,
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
    id: "moves-before-flank", level: "warn", says: "A count of the neighbours' teams comes after every move that could change it.",
    first: moves, then: t => has(t, "countNeighbours"),
    why: (mover, count) => `${count} would come before ${mover}, and would count the neighbours' teams before that move changes them.`,
  },
  {
    id: "moves-before-last-look", level: "warn", says: "A look at the cards as the night ends comes after every move.",
    first: moves, then: t => t.action.phase === "last" && has(t, "look", "lookDealt") && !has(t, "bite"),
    why: (mover, look) => `${look} would come before ${mover}: meant to see the cards as the night ends, it would miss that move.`,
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

/** Every "a is meant to come before b" pair among the actions of a deck, with the constraint that says so. */
interface Edge { first: ActionId; then: ActionId; level: "warn" | "block"; rule: string; text: (first: string, then: string) => string }
function edges(present: ActionId[], deck: RoleId[]): Edge[] {
  const info = new Map(present.map(t => [t, turnInfo(t, deck)]));
  const out: Edge[] = [];
  for (const rule of ORDER_RULES) for (const a of present) {
    const ia = info.get(a)!;
    if (!rule.first(ia)) continue;
    for (const b of present) {
      const ib = info.get(b)!;
      if (b === a || !rule.then(ib) || (rule.pair && !rule.pair(ia, ib))) continue;
      if (!rule.pair && rule.then(ia) && rule.first(ib)) continue; // both in both classes: no order between them
      out.push({ first: a, then: b, level: rule.level, rule: rule.id, text: rule.why });
    }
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
 * The default order of the night for a deck: a stable topological sort of its actions over every declared constraint
 * (ORDER_RULES and the actions' own `after` / `before`). Among the actions free to go next, the one with the earliest
 * phase goes first, then the one declared first in NIGHT_ACTIONS. If constraints ever contradict each other (a cycle),
 * the same tie-break picks among what is left, so the result is always deterministic. Every stack is stacked.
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
 * The order in force for a deck, given the table's own order (a list of entries, or none).
 *  - Unknown entries, repeats and actions not in the deck are ignored.
 *  - An action listed with any `#k` entry is unpacked: each of its copies (1 to the number of cards that perform it)
 *    has an entry; a copy the list leaves out follows the last listed copy; a copy beyond the deck's count is dropped.
 *    A group action, or one a single card performs, is never unpacked.
 *  - An action of the deck the list leaves out goes just before the first listed entry whose action follows it in the
 *    default order, or last if none does. A mirror follows its original.
 */
/**
 * The table rule "The Lure follows the ember" (`lureAfterEmber`): every Lure entry moves to just after the last
 * Ember-Carrier entry, if it stood before it. Applied to the order in force when a game is dealt, after the table's own
 * order, so the rule holds whatever order the host set. Entries are otherwise untouched.
 */
export function applyRuleOrder(order: Entry[], rules?: { lureAfterEmber?: boolean }): Entry[] {
  if (!rules?.lureAfterEmber) return order;
  const lastCarry = order.map(entryAction).lastIndexOf("carry");
  if (lastCarry < 0) return order;
  const early = order.filter((e, i) => entryAction(e) === "lure" && i < lastCarry);
  if (!early.length) return order;
  const rest = order.filter(e => !early.includes(e));
  const at = rest.map(entryAction).lastIndexOf("carry") + 1;
  return [...rest.slice(0, at), ...early, ...rest.slice(at)];
}

export function nightSchedule(deck: RoleId[], custom?: readonly Entry[] | null): Entry[] {
  const base = defaultOrder(deck);
  if (!custom?.length) return base;
  // An entry whose action is not in the deck stands for the deck's mirrors of it (an order saved when they shared one entry).
  const names = new Set(custom.filter(e => typeof e === "string").map(entryAction));
  const listed = custom.filter(e => typeof e === "string").flatMap(e =>
    base.includes(entryAction(e)) ? [e] : base.filter(a => NIGHT_ACTION[a].mirrors === entryAction(e) && !names.has(a)));
  const unpacked = new Set(listed.filter(e => entryCopy(e) !== null && canUnpack(entryAction(e), deck)).map(entryAction));
  const out: Entry[] = [];
  for (const e of listed) {
    const a = entryAction(e), k = entryCopy(e);
    const entry = unpacked.has(a) ? (k !== null && k <= copiesOf(a, deck) ? copyEntry(a, k) : null) : a;
    if (entry && !out.includes(entry)) out.push(entry);
  }
  for (const a of unpacked) for (let k = 1; k <= copiesOf(a, deck); k++) {
    if (out.includes(copyEntry(a, k))) continue;
    let at = -1;
    out.forEach((e, i) => { if (entryAction(e) === a) at = i; });
    out.splice(at + 1, 0, copyEntry(a, k));
  }
  for (const id of base) {
    if (out.some(e => entryAction(e) === id)) continue;
    // A mirror the list leaves out (an order saved before it had an entry, say) follows its original.
    const family = NIGHT_ACTION[id].mirrors, kin = family ? out.reduce((at, e, i) => { const a = entryAction(e); return a === family || NIGHT_ACTION[a]?.mirrors === family ? i : at; }, -1) : -1;
    if (kin >= 0) { out.splice(kin + 1, 0, id); continue; }
    const later = new Set(base.slice(base.indexOf(id) + 1));
    const at = out.findIndex(x => later.has(entryAction(x)));
    out.splice(at < 0 ? out.length : at, 0, id);
  }
  return out;
}
export const sameOrder = (a: readonly Entry[], b: readonly Entry[]) => a.length === b.length && a.every((x, i) => x === b[i]);
/** Whether a table's own order changes nothing for this deck. */
export const isDefaultOrder = (deck: RoleId[], custom?: readonly Entry[] | null) => sameOrder(nightSchedule(deck, custom), defaultOrder(deck));
/** An order with one entry moved to a position (counted from 1). */
export function moveInOrder(order: readonly Entry[], entry: Entry, position: number): Entry[] {
  const out = order.filter(x => x !== entry);
  out.splice(Math.max(0, Math.min(out.length, position - 1)), 0, entry);
  return out;
}
/** An order with one action's stack unpacked into its copies (in place, in sequence), or its copies gathered back into one entry (where the first of them stands). */
export function unpackInOrder(deck: RoleId[], order: readonly Entry[], action: ActionId, unpack: boolean): Entry[] {
  const at = order.findIndex(e => entryAction(e) === action);
  if (at < 0 || !canUnpack(action, deck)) return [...order];
  const rest = order.filter(e => entryAction(e) !== action);
  const before = order.slice(0, at).filter(e => entryAction(e) !== action).length;
  rest.splice(before, 0, ...(unpack ? Array.from({ length: copiesOf(action, deck) }, (_, k) => copyEntry(action, k + 1)) : [action]));
  return rest;
}

/** One broken constraint of an order: shown at `at` (the entry that comes too late), about `others` (the entries before it that it was meant to precede). */
export interface OrderIssue { rule: string; level: "warn" | "block" | "note"; at: Entry; others: Entry[]; text: string }

const quoted = (ids: ActionId[]) => {
  const names = [...new Set(ids)].map(id => `"${NIGHT_ACTION[id].name}"`);
  if (names.length > 3) return `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
};

/**
 * Every constraint an order breaks for a deck, one issue per constraint and late entry, blocking ones first. A
 * read-only stack the host has unpacked gets a note: its copies now sit at different points, so their holders can tell
 * them apart.
 */
export function orderIssues(deck: RoleId[], order: readonly Entry[]): OrderIssue[] {
  const present = turnsInDeck(deck).filter(t => order.some(e => entryAction(e) === t));
  const pos = new Map(order.map((t, i) => [t, i]));
  const entriesOf = (a: ActionId) => order.filter(e => entryAction(e) === a);
  const groups = new Map<string, { e: Edge; at: Entry; others: Entry[] }>();
  for (const e of edges(present, deck)) for (const late of entriesOf(e.first)) {
    const early = entriesOf(e.then).filter(x => pos.get(x)! < pos.get(late)!);
    if (!early.length) continue;
    const key = `${e.rule}|${late}`;
    const g = groups.get(key) ?? { e, at: late, others: [] };
    g.others.push(...early);
    groups.set(key, g);
  }
  const rank = { block: 0, warn: 1, note: 2 };
  const out: OrderIssue[] = [...groups.values()].map(({ e, at, others }) => ({ rule: e.rule, level: e.level, at, others: others.sort((a, b) => pos.get(a)! - pos.get(b)!), text: e.text(quoted([entryAction(at)]), quoted(others.map(entryAction))) }));
  for (const a of present) {
    const first = entriesOf(a)[0];
    if (entryCopy(first) !== null && !isMutating(NIGHT_ACTION[a])) out.push({ rule: "unpacked-read-only", level: "note", at: first, others: [], text: `The copies of "${NIGHT_ACTION[a].name}" only look, so stacked they are indistinguishable. Unpacked, each holder learns which of these places was theirs.` });
  }
  return out.sort((a, b) => (a.level === b.level ? pos.get(a.at)! - pos.get(b.at)! : rank[a.level] - rank[b.level]));
}

/** Why the engine cannot run a deck in this order, or null: the first blocking issue. */
export function nightOrderProblem(deck: RoleId[], custom?: readonly Entry[] | null): string | null {
  if (!custom?.length) return null;
  const block = orderIssues(deck, nightSchedule(deck, custom)).find(i => i.level === "block");
  return block ? `The night order cannot be played: ${block.text} Keep the copies first, or reset the night order.` : null;
}

/** The order in force as rows for a list or a rules text: each entry, who performs it in this deck, and what its place costs. */
export function describeOrder(deck: RoleId[], custom?: readonly Entry[] | null) {
  const order = nightSchedule(deck, custom), base = defaultOrder(deck), issues = orderIssues(deck, order);
  return {
    order, isDefault: sameOrder(order, base), default: base, issues,
    turns: order.map((entry, i) => {
      const action = NIGHT_ACTION[entryAction(entry)], copy = entryCopy(entry);
      return {
        position: i + 1, entry, action, copy,
        /** How many cards of the deck this entry stands for: the whole stack or group, or one unpacked copy. */
        count: copy === null ? copiesOf(action.id, deck) : 1,
        stackable: canUnpack(action.id, deck), group: !!action.group, mutating: isMutating(action), copyPhase: isCopy(action),
        performers: performersOf(action.id, deck), defaultPosition: base.indexOf(action.id) + 1, issues: issues.filter(x => x.at === entry),
      };
    }),
  };
}
