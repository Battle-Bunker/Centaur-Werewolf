/** The 23 Dec 2026 additions: Pale Foal, Assayer, Scapegoat, Firefly, Brander, Picket, Stoker. */
import { describe, expect, it } from "vitest";
import { dayCompare, dealFixed, deckProblem, freshProgress, orderOf, resolveVote, runTurn, type GameState, type LogEntry, type NightSeat, type Plan } from "./engine";
import { ROLE, type RoleId, type Slot } from "./roles";

const rng = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const P = (i: number): Slot => ({ k: "p", i });
const state = (dealt: RoleId[], center: RoleId[]): GameState => dealFixed([...dealt, ...center], dealt.length, {});
const pick = (targets: Slot[], role?: RoleId) => ({ branches: [], otherwise: { kind: "pick" as const, targets, ...(role ? { role } : {}) } });
function night(s: GameState, plans: Record<number, Plan> = {}): LogEntry[] {
  const log: LogEntry[] = [], r = rng(7);
  const seats: NightSeat[] = s.dealt.map((_, i) => ({ plan: plans[i] ?? {}, progress: freshProgress(), adoptPlans: {} }));
  orderOf(s).forEach((entry, turn) => log.push(...runTurn(s, entry, seats, turn + 1, r, log, { force: true })));
  return log;
}
const of = (log: LogEntry[], seat: number, step: string) => log.find(e => e.seat === seat && e.step === step)?.ev;

describe("Pale Foal", () => {
  it("wakes with the pack, looks like a Foal to a Sage and counts as a Werewolf", () => {
    const log = night(state(["palefoal", "werewolf", "sage", "centaur", "rustler"], ["centaur", "sentry", "pickpocket"]), { 2: { read: pick([P(0)]) } });
    expect(of(log, 2, "read")).toMatchObject({ kind: "look", roles: ["centaur"] });
    expect(of(log, 1, "pack")).toMatchObject({ kind: "seats", seats: [0] });
    expect(resolveVote(["palefoal", "werewolf", "sage", "centaur", "rustler"], [2, 0, 0, 0, 0]).winningTeam).toBe("centaur");
  });
  it("needs a Foal in the deck", () => {
    expect(deckProblem(["palefoal", "sage", "rustler", "sentry", "pickpocket", "drifter"], 3, 3)).toMatch(/needs a Foal/);
    expect(deckProblem(["palefoal", "sage", "rustler", "sentry", "pickpocket", "centaur"], 3, 3)).toBeNull();
  });
});

describe("Assayer", () => {
  const cards: RoleId[] = ["assayer", "werewolf", "moonsage", "phoenix", "rustler", "lure"], center: RoleId[] = ["centaur", "sentry", "sage"];
  const ask = (a: number, b: number, dress?: [number, RoleId]) => of(night(state(cards, center), { 0: { compare: pick([P(a), P(b)]) }, 5: { lure: dress ? pick([P(dress[0])], dress[1]) : pick([{ k: "c", i: 0 }], "sage") } }), 0, "compare");
  it("learns only whether two players' cards look to be on one team", () => {
    expect(ask(1, 3)).toEqual({ kind: "compare", slots: [P(1), P(3)], same: false });
    expect(ask(3, 5)).toMatchObject({ same: true });
    expect(ask(1, 2)).toMatchObject({ same: false }); // the Moonsage passes for a Sage
    expect(ask(1, 3, [3, "werewolf"])).toMatchObject({ same: true }); // a dressed Phoenix
  });
});

describe("Scapegoat", () => {
  const cards: RoleId[] = ["werewolf", "scapegoat", "sage", "centaur"];
  it("falls beside a Werewolf without costing the Centaurs, but wins nothing alone", () => {
    const tie = resolveVote(cards, [1, 0, 0, 1]);
    expect(tie.deaths).toEqual([0, 1]);
    expect(tie).toMatchObject({ winningTeam: "centaur", wolvesDown: 1, centaursDown: 0 });
    expect(tie.counted?.[1]?.text).toMatch(/without a Blood Price/);
    expect(resolveVote(cards, [2, 0, 0, 2]).winningTeam).toBe("werewolf"); // an ordinary Centaur
    expect(resolveVote(cards, [1, 0, 1, 1]).winningTeam).toBe("werewolf");
  });
});

describe("Firefly", () => {
  it("is unknown to the Kindlers, knows no Phoenix and wins with the Pyre", () => {
    const cards: RoleId[] = ["firefly", "phoenix", "kindler", "werewolf", "sage"];
    const log = night(state(cards, ["centaur", "sentry", "rustler"]));
    expect(log.filter(e => e.seat === 0).map(e => e.ev.kind)).toEqual(["look"]);
    expect(log.filter(e => e.seat === 2 && e.ev.kind === "seats").map(e => (e.ev as { seats: number[] }).seats)).toEqual([[1], []]);
    expect(resolveVote(cards, [1, 0, 1, 1, 1]).winners).toEqual([0, 1, 2]);
  });
  it("is hunted as a Kindler when nobody is on the Werewolf team", () => {
    expect(resolveVote(["firefly", "phoenix", "sage", "centaur"], [2, 0, 0, 0]).winningTeam).toBe("centaur");
    expect(ROLE.firefly.twinOf).toBe("centaur");
  });
});

describe("Brander", () => {
  it("makes the card it picks look like a Werewolf, wherever it moves", () => {
    const s = state(["brander", "phoenix", "sage", "rustler", "embercarrier"], ["centaur", "sentry", "werewolf"]);
    const log = night(s, { 0: { brand: pick([P(1)]) }, 4: { carry: pick([P(1), P(3)]) }, 2: { read: pick([P(3)]) } });
    expect(of(log, 0, "brand")).toMatchObject({ kind: "distort", role: "werewolf" });
    expect(of(log, 2, "read")).toMatchObject({ kind: "look", roles: ["werewolf"] });
  });
});

describe("Picket", () => {
  it("counts the moved cards among its three, and is not told which", () => {
    const s = state(["embercarrier", "sage", "picket", "centaur", "werewolf"], ["phoenix", "sentry", "werewolf"]);
    const log = night(s, { 0: { carry: pick([P(1), P(4)]) } });
    expect(log.filter(e => e.seat === 2).map(e => e.ev)).toEqual([{ kind: "count", label: "Moved cards among your three", n: 1 }]);
  });
});

describe("Stoker", () => {
  const stoke = { 0: { stoke: pick([P(1)]) } };
  it("gives a player the Phoenix that lies in the centre", () => {
    const s = state(["stoker", "sage", "rustler", "werewolf", "centaur"], ["phoenix", "sentry", "werewolf"]);
    const log = night(s, stoke);
    expect(s.cards[1]).toBe("phoenix");
    expect(s.center).toContain("sage");
    expect(log.filter(e => e.seat === 1 && JSON.stringify(e.ev).includes("phoenix"))).toEqual([]);
  });
  it("does nothing when a player was dealt the Phoenix", () => {
    const s = state(["stoker", "sage", "phoenix", "werewolf", "centaur"], ["rustler", "sentry", "werewolf"]);
    expect(of(night(s, stoke), 0, "stoke")).toMatchObject({ kind: "void" });
    expect(s.cards[2]).toBe("phoenix");
  });
});

describe("Blinkered Sage", () => {
  const deck = ["blinkered", "sage", "werewolf", "centaur", "rustler"], centre = ["phoenix", "sentry", "werewolf"];
  it("knows the Werewolves, reads nothing, and looks like a Sage", () => {
    const log = night(state(deck, centre), { 1: { read: pick([P(0)]) } });
    expect(log.filter(e => e.seat === 0).map(e => e.ev)).toEqual([{ kind: "seats", label: "The Werewolves (as dealt)", seats: [2] }]);
    expect(of(log, 1, "read")).toMatchObject({ kind: "look", roles: ["sage"] });
  });
  it("needs a Sage in the deck", () => {
    expect(deckProblem([...deck, ...centre], 5, 3)).toBeNull();
    expect(deckProblem([...deck, ...centre].map(r => (r === "sage" ? "centaur" : r)), 5, 3)).toMatch(/needs a Sage/);
  });
});

describe("Show Pony", () => {
  const count = (s: GameState, plans: Record<number, Plan>) => of(night(s, plans), 0, "preen");
  const cards = ["showpony", "sage", "rustler", "centaur", "werewolf"], centre = ["phoenix", "sentry", "werewolf"];
  const quiet: Plan = { scent: pick([P(1)]) };
  it("counts the other players who looked at the card in front of it, not looks elsewhere", () => {
    expect(count(state(cards, centre), { 1: { read: pick([P(0)]) }, 2: { peek: pick([P(0)]) }, 4: quiet })).toMatchObject({ kind: "count", n: 2 });
    expect(count(state(cards, centre), { 1: { read: pick([P(2)]) }, 2: { peek: pick([P(1)]) }, 4: quiet })).toMatchObject({ kind: "count", n: 0 });
  });
  it("counts a lone wolf's scent, but not an Assayer's comparison", () => {
    const s = state(["showpony", "assayer", "centaur", "sentry", "werewolf"], centre);
    expect(count(s, { 1: { compare: pick([P(0), P(2)]) }, 4: { scent: pick([P(0)]) } })).toMatchObject({ kind: "count", n: 1 });
  });
  it("counts a look at whatever card lay in its place at the time", () => {
    const s = state(["showpony", "wrangler", "nightmare", "centaur", "torchbearer"], centre);
    expect(count(s, { 1: { wrangle: pick([P(0), P(3)]) }, 4: { unmask: pick([P(0)]) } })).toMatchObject({ kind: "count", n: 1 });
    expect(s.cards[0]).toBe("centaur");
  });
});

describe("Day Mare", () => {
  const centre: RoleId[] = ["phoenix", "sentry", "centaur"];
  it("compares the cards two players hold after the night's moves, not the ones they were dealt", () => {
    const s = state(["daymare", "wrangler", "werewolf", "sage", "werewolf"], centre);
    expect(dayCompare(s, 0, 2, 4)).toEqual({ kind: "compare", slots: [P(2), P(4)], same: true });
    night(s, { 1: { wrangle: pick([P(2), P(3)]) } });
    expect(dayCompare(s, 0, 2, 4)).toMatchObject({ same: false });
    expect(dayCompare(s, 0, 3, 4)).toMatchObject({ same: true });
  });
  it("is fooled by a card that passes for another", () => {
    const s = state(["daymare", "palefoal", "werewolf", "sage", "rustler"], centre);
    expect(dayCompare(s, 0, 1, 3)).toMatchObject({ same: true });
  });
});
