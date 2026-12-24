/**
 * What a night step can use from the steps before it: typed VARIABLES, as in a workflow builder.
 *
 * The night is planned in advance, so a player writes their later steps before they have learned anything. Every earlier
 * step of their script therefore declares, from its effects alone, the values it will produce: cards (a seat the player
 * is told of, a card they looked at), roles (a card seen, the census), teams, yes/no answers and numbers. A later step
 * may then
 *   - aim at one: a target `{ "var": "gather.phoenix" }` in place of a slot;
 *   - name one: a role `{ "var": "pack.centre" }` in place of a role id;
 *   - depend on one: a branch's `when` conditions.
 *
 * A variable holds what the player was TOLD (their journal), never the truth behind it. Nothing here is written per role
 * or per action: a new action's effects give it its variables. A script always runs in its own order, whatever the
 * table's night order, so everything an earlier step tells is known by the time a later one is resolved.
 */
import type { LogEntry, LogEvent } from "./engine";
import { ROLE, type Effect, type Pool, type RoleDef, type RoleId, type Slot, type StepDef, type Team } from "./roles";
import type { Rules } from "./settings";

/**
 * A use of a variable. Targets only: `except` leaves out the cards that this other variable holds; `nearest` takes, of
 * several, the first clockwise from the player (then centre cards in order) instead of one at random.
 */
export interface VarRef { var: string; except?: string; nearest?: true }
export type Target = Slot | VarRef;
export const isVar = (x: unknown): x is VarRef => typeof x === "object" && x !== null && "var" in x;

export type VarType = "cards" | "roles" | "teams" | "flag" | "number";
export interface VarValue { cards?: Slot[]; roles?: RoleId[]; teams?: Team[]; flag?: boolean; number?: number }

/**
 * One condition on a variable.
 * some: whether it holds any card (or role) at all. has: whether it holds this card, or any card of another variable.
 * roles, teams: whether it holds any of these. is: a yes/no answer. min, max: bounds, both included, on a number or on how many cards it holds.
 */
export type Cond =
  | { var: string; some: boolean }
  | { var: string; has: Target }
  | { var: string; roles: RoleId[] }
  | { var: string; teams: Team[] }
  | { var: string; is: boolean }
  | { var: string; min?: number; max?: number };

export interface NightVar {
  /** "<step>.<name>", e.g. "gather.phoenix". Unique within a role's script. */
  id: string;
  type: VarType;
  /** In the player's words: "Fellow Kindlers". */
  label: string;
  /** One of what it holds, as a choice: "A fellow Kindler". The label where absent. */
  one?: string;
  /** cards: where such a card can lie, seen from the player. */
  pools?: Pool[];
  /** cards: the player picked them themselves, at that step. */
  picked?: true;
  /** cards: all of them have this tag (a seat list). */
  tag?: string;
  /** cards: at most this many seats are told. */
  limit?: number;
  /** cards: seats whose cards were swapped. */
  swapped?: true;
  /** It always holds something, once its step has happened. */
  sure?: true;
  /** Only under this table rule. */
  when?: (rules: Rules) => boolean;
  read(events: LogEvent[], picks: Slot[], seat: number): VarValue;
}

const seat = (i: number): Slot => ({ k: "p", i });
type Ev<K extends LogEvent["kind"]> = Extract<LogEvent, { kind: K }>;
const of = <K extends LogEvent["kind"]>(evs: LogEvent[], kind: K) => evs.filter((e): e is Ev<K> => e.kind === kind);
/** One of a list of seats, by the tag its cards share. */
const ONE: Record<string, string> = { phoenix: "The Phoenix", kindler: "A fellow Kindler", pack: "A packmate", wolf: "A Werewolf", scout: "The scout", yoke: "A fellow Yokemate" };
/** A list's name without the reminder that it is about cards as dealt (the journal keeps it). */
const short = (label: string) => label.replace(/ \(as dealt\)$/, "");
const TEAM_ONLY = "The team you sensed";

/** The variables one effect of a step produces. */
function varsOfEffect(e: Effect, step: StepDef): NightVar[] {
  const v = (name: string, type: VarType, label: string, read: NightVar["read"], more: Partial<NightVar> = {}): NightVar => ({ id: `${step.id}.${name}`, type, label, read, ...more });
  switch (e.kind) {
    case "learnSeats": {
      const mine = (evs: LogEvent[]) => of(evs, "seats").filter(x => x.label === e.label);
      return [
        v(e.tag, "cards", short(e.label), evs => ({ cards: mine(evs).flatMap(x => x.seats.map(seat)) }), { pools: ["others"], tag: e.tag, one: ONE[e.tag], limit: e.limit }),
        ...(e.named ? [v(`${e.tag}Role`, "roles", `${e.label}'s card`, evs => ({ roles: mine(evs).flatMap(x => x.roles ?? []) }))] : []),
      ];
    }
    case "followSwaps": return [v("swapped", "cards", e.label, evs => ({ cards: of(evs, "seats").filter(x => x.label === e.label).flatMap(x => x.seats.map(seat)) }), { pools: ["self", "others"], swapped: true })];
    case "learnActive": return [v("active", "cards", e.label, evs => ({ cards: of(evs, "seats").filter(x => x.label === e.label).flatMap(x => x.seats.map(seat)) }), { pools: ["others"] })];
    case "learnMoved": return e.count
      ? [v("moved", "number", "How many of your three cards moved", evs => ({ number: of(evs, "count")[0]?.n }))]
      : [v("moved", "cards", "Cards that moved", evs => ({ cards: of(evs, "moved").flatMap(x => x.slots.filter((_, i) => x.moved[i])) }), { pools: ["self", "cw", "ccw"] })];
    case "look": return e.reveal === "team"
      ? [v("team", "teams", TEAM_ONLY, evs => ({ teams: of(evs, "look").flatMap(x => x.teams ?? []) }))]
      : [v("role", "roles", "The card you saw", evs => ({ roles: of(evs, "look").flatMap(x => x.roles ?? []) }), { sure: true })];
    case "lookBelievers":
    case "lookDealt": return [
      v("seats", "cards", e.label, evs => ({ cards: of(evs, "look").flatMap(x => x.slots) }), { pools: ["others"] }),
      v("role", "roles", "The cards you saw", evs => ({ roles: of(evs, "look").flatMap(x => x.roles ?? []) })),
    ];
    case "census": return [
      v("centre", "roles", "Roles in the centre", evs => ({ roles: of(evs, "census").flatMap(x => x.roles) }), { sure: true, one: "A role from the centre", when: r => r.census !== "off" }),
      v("cover", "roles", "Your cover role", (evs, _p, me) => ({ roles: of(evs, "census").flatMap(x => x.covers?.flatMap(c => (c.seat === me && c.role ? [c.role] : [])) ?? []) }), { when: r => r.census !== "off" && !!r.packCovers }),
    ];
    case "witness": return [
      v("cards", "cards", "The proclaimed cards", evs => ({ cards: of(evs, "witness").flatMap(x => x.slots) }), { pools: ["center"], one: "A proclaimed card" }),
      v("role", "roles", "The proclaimed role", evs => ({ roles: of(evs, "witness").flatMap(x => x.roles) })),
    ];
    case "announce": return [v("role", "roles", "The role you proclaimed", evs => ({ roles: of(evs, "announce").flatMap(x => x.roles) }))];
    case "count":
    case "countLookers":
    case "countNeighbours": return [v("count", "number", e.label, evs => ({ number: of(evs, "count")[0]?.n }))];
    case "learnDealt": return [v("dealt", "flag", `Another player was dealt ${ROLE[e.role]?.name ?? e.role}`, evs => ({ flag: of(evs, "dealt")[0]?.dealt }))];
    case "compare": return [v("same", "flag", "The two looked to be on one team", evs => ({ flag: of(evs, "compare")[0]?.same }))];
    // These tell the actor nothing that another variable does not (a copy is of the card just seen), or end a script.
    case "adopt": case "convert": case "overhear": case "reveal": case "swap": case "swapIn": case "rotate": case "distort": case "forge": case "bite": case "mark": return [];
  }
}

function varsOfStep(step: StepDef): NightVar[] {
  const looks = step.effects.some(e => e.kind === "look" && e.targets === "picks");
  const sensed = step.effects.some(e => e.kind === "look" && e.targets === "picks" && e.reveal === "team");
  const picked: NightVar[] = step.pick ? [{ id: `${step.id}.card`, type: "cards", picked: true, sure: true, pools: step.pick.pools, label: sensed ? "The player you sensed" : looks ? "The card you looked at" : `The card of "${step.title}"`, read: (_e, picks) => ({ cards: picks }) }] : [];
  return [...picked, ...step.effects.flatMap(e => varsOfEffect(e, step))];
}

/** Every variable a script produces. */
export const scriptVars = (role: RoleDef | undefined): NightVar[] => (role?.steps ?? []).flatMap(varsOfStep);

/**
 * The variables step `stepId` of a script can use: those of every step before it. With `rules`, only those that can
 * hold something at this table.
 */
export function varsFor(role: RoleDef, stepId: string, rules?: Rules): NightVar[] {
  const steps = role.steps ?? [], at = steps.findIndex(s => s.id === stepId), step = steps[at];
  if (at < 0) return [];
  return steps.slice(0, at)
    // A step done instead of this one, or under a rule that is off, never tells anything.
    .filter(s => step.insteadOf !== s.id && (!rules || !s.ifRule || !!rules[s.ifRule as keyof Rules]))
    // "Was another dealt X?" says nothing in a step that only happens if not.
    .filter(s => !step.ifNotDealt || !s.effects.some(e => e.kind === "learnDealt" && e.role === step.ifNotDealt))
    .flatMap(varsOfStep)
    // The lone wolf's step happens only when the pack it was told of is empty.
    .filter(v => (!step.onlyIfAlone || v.tag !== step.onlyIfAlone) && (!rules || !v.when || v.when(rules)));
}

/** Whether a step's effects already act on the card picked at an earlier step: aiming at it again would do nothing. */
export const reuses = (step: StepDef, earlier: string): boolean => {
  const from = (r: unknown): boolean => typeof r === "object" && r !== null && (("from" in r && r.from === earlier) || ("cw" in r && from(r.cw)));
  return step.effects.some(e => Object.values(e).some(from));
};

/** The values of a script's variables, from the player's own journal of that script and the targets it picked. */
export function varValues(role: RoleDef, seat: number, journal: LogEntry[], picks: Record<string, Slot[]>): (id: string) => VarValue {
  const defs = new Map(scriptVars(role).map(v => [v.id, v]));
  return id => {
    const def = defs.get(id);
    if (!def) return {};
    const step = id.slice(0, id.lastIndexOf("."));
    return def.read(journal.filter(e => e.seat === seat && e.role === role.id && e.step === step).map(e => e.ev), picks[step] ?? [], seat);
  };
}

/**
 * How many cards a list of seats can hold at a table, judged by the public deck alone: `own` is the player's dealt role
 * (their card is never in their own list), `required` the sets of roles of which one is certain to be dealt to a player.
 * What can never be told need not be offered, and a case that cannot arise needs no rule. Other lists: anything.
 */
export function holds(v: NightVar, own: RoleId, deck: RoleId[], players: number, required: RoleId[][] = []): { min: number; max: number } {
  if (v.type !== "cards") return { min: v.sure ? 1 : 0, max: Infinity };
  if (v.picked) return { min: 1, max: 1 };
  if (!v.tag) return { min: 0, max: Infinity };
  const has = (r: RoleId) => !!ROLE[r]?.tags.includes(v.tag!);
  const cards = deck.filter(has).length - (has(own) && deck.includes(own) ? 1 : 0), centre = deck.length - players;
  const cap = (n: number) => Math.min(n, players - 1, v.limit ?? Infinity);
  const certain = required.some(set => set.length > 0 && !set.includes(own) && set.every(has)) ? 1 : 0;
  return { min: cap(Math.max(certain, cards - centre, 0)), max: cap(cards) };
}

const same = (a: Slot, b: Slot) => a.k === b.k && a.i === b.i;
/** Whether a condition holds. What was never learned (the step did not happen) holds nothing and satisfies only `some: false`. */
export function condHolds(c: Cond, value: (id: string) => VarValue): boolean {
  const v = value(c.var);
  if ("some" in c) return !!(v.cards?.length || v.roles?.length) === c.some;
  if ("has" in c) { const { has } = c; const want = isVar(has) ? value(has.var).cards ?? [] : [has]; return want.some(w => v.cards?.some(x => same(x, w))); }
  if ("roles" in c) return c.roles.some(r => v.roles?.includes(r));
  if ("teams" in c) return c.teams.some(t => v.teams?.includes(t));
  if ("is" in c) return v.flag === c.is;
  const n = v.cards ? v.cards.length : v.number;
  return n !== undefined && n >= (c.min ?? -Infinity) && n <= (c.max ?? Infinity);
}

/** The condition types each variable type takes. */
const FITS: Record<VarType, string[]> = { cards: ["some", "has", "min", "max"], roles: ["some", "roles"], teams: ["teams"], flag: ["is"], number: ["min", "max"] };
const list = (vars: NightVar[]) => vars.map(v => v.id).join(", ") || "(none)";

/** Why a variable cannot be used here, or null. */
export function varProblem(id: string, type: VarType, vars: NightVar[]): string | null {
  const v = vars.find(x => x.id === id);
  if (!v) return `There is no "${id}" to use at this step: choose from ${list(vars)}.`;
  return v.type === type ? null : `"${id}" holds ${v.type}, not ${type}: choose from ${list(vars.filter(x => x.type === type))}.`;
}
export function condProblem(c: Cond, vars: NightVar[]): string | null {
  const v = vars.find(x => x.id === c.var);
  if (!v) return varProblem(c.var, "cards", vars);
  const keys = Object.keys(c).filter(k => k !== "var" && (c as Record<string, unknown>)[k] !== undefined);
  if (!keys.length || !keys.every(k => FITS[v.type].includes(k))) return `"${c.var}" holds ${v.type}: test it with ${FITS[v.type].map(k => `"${k}"`).join(" or ")}.`;
  return "has" in c && isVar(c.has) ? varProblem(c.has.var, "cards", vars) : null;
}
