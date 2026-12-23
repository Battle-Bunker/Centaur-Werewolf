/**
 * The 14 Dec 2026 additions: the table rule "The Lure follows the ember" (lureAfterEmber), two cards that swap OTHER
 * players' cards (the Matchmaker, the Horse Thief) and two loners (the Old Nag, the Gadfly).
 */
import { describe, expect, it } from "vitest";
import { dawn, dealFixed, freshProgress, orderOf, resolveVote, runTurn, seatTeam, type GameState, type LogEntry, type NightSeat, type Plan } from "./engine";
import { applyRuleOrder, defaultOrder } from "./nightOrder";
import { ROLE, type RoleId, type Slot } from "./roles";
import type { Rules } from "./settings";

const rng = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const P = (i: number): Slot => ({ k: "p", i });
const state = (dealt: string[], center: string[], rules: Partial<Rules> = {}): GameState => dealFixed([...dealt, ...center], dealt.length, rules);
const pick = (...targets: Slot[]) => ({ branches: [], otherwise: { kind: "pick" as const, targets } });
/** The whole night in the order IN FORCE for this game (state.order), undecided steps forced at random, then dawn. */
function night(s: GameState, plans: Record<number, Plan> = {}, seed = 7): LogEntry[] {
  const log: LogEntry[] = [], r = rng(seed);
  const seats: NightSeat[] = s.dealt.map((_, i) => ({ plan: plans[i] ?? {}, progress: freshProgress(), adoptPlans: {} }));
  orderOf(s).forEach((entry, turn) => log.push(...runTurn(s, entry, seats, turn + 1, r, log, { force: true })));
  log.push(...dawn(s, [...s.dealt, ...s.dealtCenter], 99, r));
  return log;
}

describe("the Lure follows the ember (lureAfterEmber)", () => {
  const deck = ["lure", "embercarrier", "phoenix", "sage", "werewolf", "centaur", "werewolf", "centaur", "rustler"];
  it("moves the Lure's dress after the carry only when the rule is on, whatever order the host set", () => {
    const base = defaultOrder(deck);
    expect(base.indexOf("lure")).toBeLessThan(base.indexOf("carry"));
    const on = applyRuleOrder(base, { lureAfterEmber: true });
    expect(on.indexOf("lure")).toBe(on.indexOf("carry") + 1);
    expect([...on].sort()).toEqual([...base].sort());
    expect(applyRuleOrder(base, { lureAfterEmber: false })).toEqual(base);
    expect(applyRuleOrder(["brood", "carry", "pack", "lure"], { lureAfterEmber: true })).toEqual(["brood", "carry", "pack", "lure"]); // already after: untouched
    expect(applyRuleOrder(defaultOrder(["lure", "phoenix", "sage", "werewolf"]), { lureAfterEmber: true })).toEqual(defaultOrder(["lure", "phoenix", "sage", "werewolf"])); // no ember: untouched
    const s = state(deck.slice(0, 6), deck.slice(6), { lureAfterEmber: true });
    expect(s.order!.indexOf("lure")).toBe(s.order!.indexOf("carry") + 1);
  });
  it("shows the Lure the ember's two seats before it dresses, so it can dress the Phoenix where it lies now", () => {
    // Seats: 0 Lure, 1 Ember-Carrier, 2 Phoenix, 3 Sage, 4 Werewolf, 5 Foal.
    const s = state(deck.slice(0, 6), deck.slice(6), { lureAfterEmber: true });
    const log = night(s, {
      1: { carry: pick(P(2), P(5)) }, // the ember carries the Phoenix from seat 2 to seat 5
      0: { lure: { branches: [], otherwise: { kind: "pick", targets: [P(5)], role: "werewolf" as RoleId } } },
      3: { read: pick(P(5)) },
    });
    const told = log.find(e => e.seat === 0 && e.step === "follow")!;
    expect(told.ev).toEqual({ kind: "seats", label: "Seats the ember swapped", seats: [2, 5] });
    expect(s.cards[5]).toBe("phoenix");
    const read = log.find(e => e.seat === 3 && e.step === "read")!;
    expect(read.ev).toMatchObject({ kind: "look", roles: ["werewolf"] }); // the Sage sees the dressed Phoenix
  });
  it("with the rule off, the Lure is told nothing and dresses before the carry, as before", () => {
    const s = state(deck.slice(0, 6), deck.slice(6));
    const log = night(s, { 1: { carry: pick(P(2), P(5)) }, 0: { lure: { branches: [], otherwise: { kind: "pick", targets: [P(2)], role: "werewolf" as RoleId } } } });
    expect(log.some(e => e.seat === 0 && e.step === "follow" && e.ev.kind === "seats")).toBe(false);
    expect(s.order!.indexOf("lure")).toBeLessThan(s.order!.indexOf("carry"));
  });
});

describe("cards that swap other players' cards", () => {
  it("the Matchmaker looks at one card, then may swap it with a third player's, its own card unmoved", () => {
    const s = state(["matchmaker", "werewolf", "sage", "centaur"], ["centaur", "werewolf", "rustler"]);
    const log = night(s, { 0: { eye: pick(P(1)), match: pick(P(3)) } });
    expect(log.find(e => e.seat === 0 && e.step === "eye")!.ev).toMatchObject({ kind: "look", roles: ["werewolf"] });
    expect(s.cards).toEqual(["matchmaker", "centaur", "sage", "werewolf"]);
    const kept = state(["matchmaker", "werewolf", "sage", "centaur"], ["centaur", "werewolf", "rustler"]);
    night(kept, { 0: { eye: pick(P(1)), match: { branches: [], otherwise: { kind: "skip" } } } });
    expect(kept.cards).toEqual(["matchmaker", "werewolf", "sage", "centaur"]);
    expect(ROLE.matchmaker.team).toBe("centaur");
  });
  it("a Wrangler and a Horse Thief who move the same card act in a fixed order, the Wrangler first, whatever the seats", () => {
    for (const [w, h] of [[0, 1], [1, 0]]) {
      const cards = ["sage", "sage", "werewolf", "centaur", "rustler"]; cards[w] = "wrangler"; cards[h] = "horsethief";
      const s = state(cards, ["centaur", "werewolf", "rustler"]);
      night(s, { [w]: { wrangle: pick(P(2), P(3)) }, [h]: { wrangle: pick(P(3), P(4)) } });
      expect(s.cards.slice(2)).toEqual(["centaur", "rustler", "werewolf"]);
    }
  });
  it("the Horse Thief swaps two others right after the Wrangler, passes as a Wrangler, and is a wolf ally", () => {
    expect(ROLE.horsethief).toMatchObject({ team: "werewolf", twinOf: "wrangler", looksAs: "wrangler", night: ["allies", "wrangle-horsethief"] });
    expect(ROLE.horsethief.tags).not.toContain("wolf");
    const s = state(["horsethief", "werewolf", "sage", "centaur"], ["centaur", "werewolf", "rustler"]);
    const log = night(s, { 0: { wrangle: pick(P(2), P(3)) }, 2: { read: pick(P(0)) } });
    expect(s.cards).toEqual(["horsethief", "werewolf", "centaur", "sage"]);
    // The Sage read seat 0 before the move and saw a Wrangler.
    expect(log.find(e => e.seat === 2 && e.step === "read")!.ev).toMatchObject({ kind: "look", roles: ["wrangler"] });
    expect(seatTeam(s, 0)).toBe("werewolf");
  });
});

describe("loners: the Old Nag and the Gadfly", () => {
  it("the Old Nag wins only if eliminated, and its death counts for neither main team", () => {
    const cards = ["oldnag", "werewolf", "sage", "centaur"] as RoleId[];
    const out = resolveVote(cards, [1, 0, 0, 0]);
    expect(out.deaths).toEqual([0]);
    expect(out.winners).toContain(0);
    expect(out.winningTeam).toBe("werewolf"); // no Werewolf fell
    expect(out.counted?.[0]?.as).toBe("other");
    const lived = resolveVote(cards, [1, 1, 1, 1]);
    expect(lived.winners).not.toContain(0);
    expect(lived.winningTeam).toBe("centaur");
  });
  it("the Gadfly wins if two players vote for it and it survives", () => {
    const cards = ["gadfly", "werewolf", "sage", "centaur", "centaur"] as RoleId[];
    const won = resolveVote(cards, [1, 0, 0, 1, 1]); // two votes on the Gadfly, three on the Werewolf
    expect(won.deaths).toEqual([1]);
    expect(won.winners).toContain(0);
    expect(won.why[0]).toMatch(/2 players voted for them/);
    const one = resolveVote(cards, [1, 0, 1, 1, 1]);
    expect(one.winners).not.toContain(0);
    const dead = resolveVote(cards, [1, 0, 0, 0, 1]);
    expect(dead.deaths).toEqual([0]);
    expect(dead.winners).not.toContain(0);
  });
  it("an Oxpecker bonded to a winning Old Nag wins with it", () => {
    const cards = ["oldnag", "oxpecker", "werewolf", "sage"] as RoleId[];
    const out = resolveVote(cards, [2, 0, 0, 0], { marks: { oxpecker: 0 } });
    expect(out.winners).toEqual(expect.arrayContaining([0, 1]));
  });
});
