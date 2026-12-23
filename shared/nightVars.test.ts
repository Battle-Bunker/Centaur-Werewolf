/** Night steps that use what earlier steps told (shared/nightVars.ts): as a target, a role to name, or a condition. */
import { describe, expect, it } from "vitest";
import { COMMAND } from "./commands";
import { dealFixed, freshProgress, isAuto, nightTurns, resolveNight, seededRng, targetVars, validPlan, type Branch, type Decision, type LogEntry, type Plan, type StepPlan } from "./engine";
import { holds, varsFor } from "./nightVars";
import { ROLE, ROLES, type RoleId, type Slot } from "./roles";
import { DEFAULT_RULES } from "./settings";
import { describe as say } from "./text";

const P = (i: number): Slot => ({ k: "p", i });
const rule = (otherwise: Decision, ...branches: Branch[]): StepPlan => ({ branches, otherwise });
const at = (...targets: (Slot | { var: string; except?: string })[]): Decision => ({ kind: "pick", targets });
const dress = (target: Slot | { var: string; except?: string }, role: RoleId | { var: string }): Decision => ({ kind: "pick", targets: [target], role });
function night(cards: RoleId[], players: number, plans: Record<number, Plan>, opts: { rules?: object; seed?: number; order?: string[] } = {}) {
  const s = dealFixed(cards, players, { ...DEFAULT_RULES, nightNoise: 0, ...opts.rules }, opts.order as never);
  const deck = [...cards];
  for (const [seat, plan] of Object.entries(plans)) for (const [step, p] of Object.entries(plan)) {
    const shape = { players, center: cards.length - players, deck };
    expect(validPlan(ROLE[cards[+seat]], step, +seat, shape, p), `${cards[+seat]} ${step}`).toBeNull();
    expect(COMMAND["night.planStep"].params.safeParse({ step, plan: p }).success, "accepted by the command").toBe(true);
  }
  const seats = s.dealt.map((_, i) => ({ plan: plans[i] ?? {}, progress: freshProgress() }));
  const seed = opts.seed ?? 1;
  let h = 0; for (const c of cards.join()) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const log = resolveNight(s, seats, label => { let x = h ^ seed; for (const c of label) x = (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0; return seededRng(x); });
  return { s, log, of: (seat: number, step: string) => log.filter(e => e.seat === seat && e.step === step) };
}
const dressed = (es: LogEntry[]) => { const ev = es.find(e => e.ev.kind === "distort")!.ev; return ev.kind === "distort" ? { slot: ev.slot, role: ev.role } : null; };

describe("the Lure and the Phoenix", () => {
  const lure = rule(dress({ var: "gather.phoenix" }, "werewolf"), { when: [{ var: "gather.phoenix", some: false }], decision: dress(P(0), "sage") });
  it("dresses whoever it learns is the Phoenix, wherever they sit", () => {
    for (const seat of [1, 2, 3, 4]) {
      const cards: RoleId[] = ["lure", "sage", "werewolf", "herder", "sentry", "centaur", "rustler", "pickpocket"];
      cards.splice(seat, 0, "phoenix");
      const { of } = night(cards, 6, { 0: { lure } });
      expect(dressed(of(0, "lure"))).toEqual({ slot: P(seat), role: "werewolf" });
      expect(of(0, "lure")[0].via).toBe("queued");
    }
  });
  it("follows its other rule when no player was dealt one, and says so", () => {
    const { of } = night(["lure", "sage", "werewolf", "herder", "phoenix", "centaur", "rustler"], 4, { 0: { lure } });
    expect(dressed(of(0, "lure"))).toEqual({ slot: P(0), role: "sage" });
    expect(say(of(0, "lure")[0], { players: "abcd".split("").map(name => ({ name })) }, 0)).toContain("the branch for the Phoenix: none");
  });
  it("without such a rule, keeps the role and draws the target at random", () => {
    const hit = new Set<string>();
    for (let seed = 0; seed < 40; seed++) {
      const { of } = night(["lure", "sage", "werewolf", "herder", "phoenix", "centaur", "rustler"], 4, { 0: { lure: rule(dress({ var: "gather.phoenix" }, "werewolf")) } }, { seed });
      const d = dressed(of(0, "lure"))!;
      expect(d.role).toBe("werewolf");
      hit.add(JSON.stringify(d.slot));
    }
    expect(hit.size).toBeGreaterThan(3);
  });
  it("can depend on which player it is", () => {
    const plan = rule(dress({ var: "gather.phoenix" }, "werewolf"), { when: [{ var: "gather.phoenix", has: P(2) }], decision: dress(P(1), "sage") });
    const deal = (seat: number) => { const c: RoleId[] = ["lure", "sage", "werewolf", "herder", "centaur", "rustler"]; c.splice(seat, 0, "phoenix"); return dressed(night(c, 4, { 0: { lure: plan } }).of(0, "lure")); };
    expect(deal(2)).toEqual({ slot: P(1), role: "sage" });
    expect(deal(3)).toEqual({ slot: P(3), role: "werewolf" });
  });
  it("following the ember, aims at the seat the Phoenix was carried to", () => {
    const plan = rule(dress({ var: "gather.phoenix" }, "werewolf"), { when: [{ var: "follow.swapped", has: { var: "gather.phoenix" } }], decision: dress({ var: "follow.swapped", except: "gather.phoenix" }, "werewolf") });
    const cards: RoleId[] = ["lure", "embercarrier", "phoenix", "sage", "werewolf", "herder", "centaur", "rustler"];
    const go = (a: number, b: number) => night(cards, 5, { 0: { lure: plan }, 1: { carry: rule(at(P(a), P(b))) } }, { rules: { lureAfterEmber: true } });
    expect(dressed(go(2, 3).of(0, "lure"))!.slot).toEqual(P(3));
    expect(dressed(go(3, 4).of(0, "lure"))!.slot).toEqual(P(2));
  });
});

describe("other roles", () => {
  it("the Ember-Carrier carries the Phoenix's own card to a chosen player", () => {
    const { of } = night(["embercarrier", "sage", "werewolf", "phoenix", "herder", "centaur", "rustler"], 4, { 0: { carry: rule(at({ var: "gather.phoenix" }, P(1))) } });
    expect(of(0, "carry")[0].ev).toEqual({ kind: "swap", a: P(3), b: P(1) });
  });
  it("a target that clashes with a fixed one is replaced, never repeated", () => {
    for (let seed = 0; seed < 10; seed++) {
      const ev = night(["embercarrier", "phoenix", "werewolf", "sage", "herder", "centaur", "rustler"], 4, { 0: { carry: rule(at({ var: "gather.phoenix" }, P(1))) } }, { seed }).of(0, "carry")[0].ev;
      expect(ev.kind === "swap" && ev.b).toEqual(P(1));
      expect(ev.kind === "swap" && ev.a).not.toEqual(P(1));
    }
  });
  it("a Glamour dresses its own card as a role it learned lies in the centre", () => {
    for (let seed = 0; seed < 10; seed++) {
      const d = dressed(night(["glamour", "sage", "werewolf", "phoenix", "herder", "centaur", "rustler"], 4, { 0: { glamour: rule(dress(P(0), { var: "pack.centre" })) } }, { seed, rules: { census: "all" } }).of(0, "glamour"))!;
      expect(["herder", "centaur", "rustler"]).toContain(d.role);
    }
  });
  it("a condition on the card seen and one on what was learned must both hold", () => {
    const bite = rule({ kind: "skip" }, { roles: ["sage"], when: [{ var: "pack.pack", some: false }], decision: { kind: "do" } });
    const go = (other: RoleId) => night(["biter", "sage", other, "herder", "centaur", "rustler", "sentry"], 4, { 0: { sniff: rule(at(P(1))), bite } }).of(0, "bite").map(e => e.ev.kind);
    expect(go("sentry")).toEqual(["bite"]);
    expect(go("werewolf")).toEqual(["skip"]);
  });
  it("a random target can leave out a variable's cards", () => {
    for (let seed = 0; seed < 20; seed++) {
      const { of } = night(["lure", "phoenix", "kindler", "sage", "herder", "centaur", "rustler"], 4, { 0: { lure: rule({ kind: "pick", targets: [], random: { avoid: ["gather.phoenix"] }, role: "sage" }) } }, { seed });
      expect(of(0, "lure")[0].via).toBe("queued");
      expect(dressed(of(0, "lure"))!.slot).not.toEqual(P(1));
    }
  });
  it("works whatever the table's night order: a script runs in its own order", () => {
    const cards: RoleId[] = ["lure", "sage", "phoenix", "werewolf", "herder", "centaur", "rustler"];
    const order = [...nightTurns(cards)].sort((a, b) => Number(b === "lure") - Number(a === "lure"));
    expect(dressed(night(cards, 4, { 0: { lure: rule(dress({ var: "gather.phoenix" }, "werewolf")) } }, { order }).of(0, "lure"))!.slot).toEqual(P(2));
  });
});

describe("what a step may use", () => {
  const shape = { players: 5, center: 3, deck: ["lure", "phoenix", "sage", "werewolf", "herder", "farrier", "centaur", "rustler"] };
  it("refuses unknown, later, wrongly typed and never legal variables", () => {
    const bad = (role: RoleId, step: string, plan: StepPlan) => validPlan(ROLE[role], step, 0, shape, plan);
    expect(bad("lure", "lure", rule(dress({ var: "pack.pack" }, "sage")))).toMatch(/choose from .*gather\.phoenix/);
    expect(bad("lure", "lure", rule(dress({ var: "lure.card" }, "sage")))).toMatch(/no "lure.card"/);
    expect(bad("lure", "lure", rule(dress(P(1), { var: "gather.phoenix" })))).toMatch(/holds cards, not roles/);
    expect(bad("lure", "lure", { branches: [{ when: [{ var: "gather.phoenix", roles: ["sage"] }], decision: dress(P(1), "sage") }] })).toMatch(/test it with/);
    expect(bad("farrier", "shoe", rule(at({ var: "peek.card" })))).toMatch(/never a legal target/);
    expect(bad("sage", "read", rule(at(P(1)), { when: [{ var: "read.card", some: true }], decision: at(P(2)) }))).toMatch(/nothing to be conditional on/);
    expect(COMMAND["night.planStep"].params.safeParse({ step: "lure", plan: { branches: [{ decision: { kind: "do" } }] } }).success).toBe(false);
  });
  it("hides what this table can never tell", () => {
    const ids = (role: RoleId, step: string, rules = {}) => varsFor(ROLE[role], step, { ...DEFAULT_RULES, ...rules }).map(v => v.id);
    expect(ids("lure", "lure", { lureAfterEmber: false })).toEqual(["gather.phoenix", "gather.kindler"]);
    expect(ids("lure", "lure", { lureAfterEmber: true })).toContain("follow.swapped");
    expect(ids("glamour", "glamour", { census: "off" })).toEqual(["pack.pack"]);
    expect(ids("werewolf", "scent", { census: "all" })).not.toContain("pack.pack");
  });
  it("every deciding step after a group that learns seats can use them, for every role", () => {
    for (const r of ROLES) for (const [i, step] of (r.steps ?? []).entries()) {
      if (isAuto(step)) continue;
      const before = r.steps!.slice(0, i), vars = varsFor(r, step.id);
      expect(new Set(vars.map(v => v.id)).size, `${r.id}: ids are unique`).toBe(vars.length);
      const told = before.flatMap(s => s.effects).filter(e => e.kind === "learnSeats" && e.tag !== step.onlyIfAlone).length;
      expect(vars.filter(v => v.tag).length, `${r.id} ${step.id}`).toBe(told);
      if (told && step.pick?.pools.includes("others")) expect(targetVars(step, 0, shape, vars).filter(v => v.tag).length).toBe(told);
    }
  });
  it("a centre card seen can be used too", () => {
    expect(targetVars(ROLE.forger.steps!.find(s => s.id === "forge")!, 0, shape, varsFor(ROLE.forger, "forge")).map(v => v.id)).toEqual(["witness.cards"]);
  });
});

describe("none, one or several", () => {
  const two: RoleId[] = ["lure", "sage", "phoenix", "phoenix", "herder", "centaur", "rustler", "werewolf"];
  it("of two Phoenixes it aims at one at random, or at the nearest clockwise", () => {
    const hit = (nearest: boolean) => new Set(Array.from({ length: 30 }, (_, seed) => dressed(night(two, 5, { 0: { lure: rule({ kind: "pick", targets: [{ var: "gather.phoenix", ...(nearest ? { nearest: true as const } : {}) }], role: "werewolf" }) } }, { seed }).of(0, "lure"))!.slot!.i));
    expect(hit(false)).toEqual(new Set([2, 3]));
    expect(hit(true)).toEqual(new Set([2]));
  });
  it("nearest is counted from the player's own seat", () => {
    const cards: RoleId[] = ["phoenix", "sage", "lure", "herder", "phoenix", "centaur", "rustler", "werewolf"];
    expect(dressed(night(cards, 5, { 2: { lure: rule({ kind: "pick", targets: [{ var: "gather.phoenix", nearest: true }], role: "werewolf" }) } }).of(2, "lure"))!.slot).toEqual(P(4));
  });
  it("a rule can be for several only", () => {
    const plan = rule(dress({ var: "gather.phoenix" }, "werewolf"), { when: [{ var: "gather.phoenix", min: 2 }], decision: dress(P(0), "sage") });
    expect(dressed(night(two, 5, { 0: { lure: plan } }).of(0, "lure"))!.slot).toEqual(P(0));
    expect(dressed(night(["lure", "phoenix", "sage", "herder", "centaur", "rustler", "werewolf"], 4, { 0: { lure: plan } }).of(0, "lure"))!.slot).toEqual(P(1));
  });
  it("the same list twice gives two different cards, and fills what is missing", () => {
    const carry = { carry: rule(at({ var: "gather.phoenix" }, { var: "gather.phoenix" })) };
    const swap = (cards: RoleId[]) => { const ev = night(cards, 5, { 0: carry }).of(0, "carry")[0].ev; return ev.kind === "swap" ? [ev.a, ev.b].map(x => x.i).sort() : []; };
    expect(swap(["embercarrier", "sage", "phoenix", "phoenix", "herder", "centaur", "rustler", "werewolf"])).toEqual([2, 3]);
    const one = swap(["embercarrier", "sage", "phoenix", "herder", "sentry", "centaur", "rustler", "werewolf"]);
    expect(one).toContain(2);
    expect(new Set(one).size).toBe(2);
  });
  it("a Kindler that is a copy of the Lure is told, and aims, like any Lure", () => {
    const s = dealFixed(["echo", "lure", "phoenix", "sage", "werewolf", "herder", "centaur"], 4);
    const seats = s.dealt.map(() => ({ plan: {} as Plan, progress: freshProgress(), adoptPlans: {} as Record<RoleId, Plan> }));
    seats[0].plan = { echo: rule(at(P(1))) };
    seats[0].adoptPlans = { lure: { lure: rule(dress({ var: "gather.phoenix" }, "werewolf"), { when: [{ var: "gather.kindler", has: P(1) }], decision: dress({ var: "gather.phoenix" }, "sage") }) } };
    const log = resolveNight(s, seats, () => seededRng(3));
    expect(dressed(log.filter(e => e.seat === 0 && e.step === "lure"))).toEqual({ slot: P(2), role: "sage" });
  });
  it("knows from the deck which cases can arise", () => {
    const of = (tag: string, own: RoleId, deck: RoleId[], players: number, required: RoleId[][] = []) => holds(varsFor(ROLE[own], ROLE[own].steps!.slice(-1)[0].id).find(v => v.tag === tag)!, own, deck, players, required);
    const deck: RoleId[] = ["lure", "phoenix", "sage", "herder", "centaur", "rustler", "werewolf"];
    expect(of("phoenix", "lure", deck, 4)).toEqual({ min: 0, max: 1 });
    expect(of("kindler", "lure", deck, 4)).toEqual({ min: 0, max: 0 });
    expect(of("phoenix", "lure", [...deck, "phoenix"], 5)).toEqual({ min: 0, max: 2 });
    expect(of("phoenix", "lure", deck, 4, [["phoenix"]])).toEqual({ min: 1, max: 1 });
    expect(of("phoenix", "lure", deck, 4, [["phoenix", "lure"]])).toEqual({ min: 0, max: 1 });
    expect(of("phoenix", "lure", ["lure", "phoenix", "phoenix", "phoenix", "phoenix"], 2)).toEqual({ min: 1, max: 1 });
  });
});
