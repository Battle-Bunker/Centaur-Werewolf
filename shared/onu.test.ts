/** The One Night Ultimate Werewolf names (shared/onu.ts) and the fourteen characters added on 23 Dec 2026 to complete the list. */
import { describe, expect, it } from "vitest";
import { canUnpack } from "./nightOrder";
import { deal, dealFixed, deckProblem, freshProgress, orderOf, resolveVote, runTurn, visibleRevealed, type GameState, type LogEntry, type NightSeat, type Plan } from "./engine";
import { foundBy, foundByOnu, ONU_ROLES, onuOf } from "./onu";
import { ROLE, ROLES, type RoleId, type Slot } from "./roles";

const rng = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const P = (i: number): Slot => ({ k: "p", i });
const C = (i: number): Slot => ({ k: "c", i });
const state = (dealt: RoleId[], center: RoleId[], rules = {}): GameState => dealFixed([...dealt, ...center], dealt.length, rules);
const pick = (...targets: Slot[]) => ({ branches: [], otherwise: { kind: "pick" as const, targets } });
const skip = { branches: [], otherwise: { kind: "skip" as const } };
function night(s: GameState, plans: Record<number, Plan> = {}): LogEntry[] {
  const log: LogEntry[] = [], r = rng(7);
  const seats: NightSeat[] = s.dealt.map((_, i) => ({ plan: plans[i] ?? {}, progress: freshProgress(), adoptPlans: {} }));
  orderOf(s).forEach((entry, turn) => log.push(...runTurn(s, entry, seats, turn + 1, r, log, { force: true })));
  return log;
}
const of = (log: LogEntry[], seat: number, step: string) => log.filter(e => e.seat === seat && e.step === step).map(e => e.ev);

describe("One Night Ultimate Werewolf names", () => {
  it("cover the 28 roles of that game, each by one character of ours", () => {
    expect(ONU_ROLES).toHaveLength(28);
    expect(new Set(ONU_ROLES.map(o => o.name)).size).toBe(28);
    expect(new Set(ONU_ROLES.map(o => o.role)).size).toBe(28);
    for (const o of ONU_ROLES) expect(ROLE[o.role], o.name).toBeDefined();
  });
  it("find our character, with or without accents, by the whole name or a part of it", () => {
    for (const o of ONU_ROLES) expect(foundBy(ROLE[o.role], o.name), o.name).toBe(true);
    const hits = (q: string) => ROLES.filter(r => foundByOnu(r.id, q)).map(r => r.id).sort();
    expect(hits("doppelganger")).toEqual(["echo"]);
    expect(hits(" Troublemaker ")).toEqual(["wrangler"]);
    expect(hits("seer")).toEqual(["centaur", "dewreader", "stargazer"]);
    expect(hits("")).toEqual([]);
    expect(onuOf("chiron")).toBeUndefined();
    expect(foundBy(ROLE.sage, "")).toBe(true);
    expect(foundBy(ROLE.sage, "troublemaker")).toBe(false);
  });
});

describe("the Werewolves", () => {
  it("the Sire swaps a player's card with a centre Werewolf, and always finds one there", () => {
    const s = state(["sire", "sage", "rustler"], ["werewolf", "centaur", "sentry"]);
    night(s, { 0: { sire: pick(P(1)) } });
    expect(s.cards[1]).toBe("werewolf");
    expect(s.center[0]).toBe("sage");
    const deck: RoleId[] = ["sire", "werewolf", "sage", "rustler", "centaur", "sentry"];
    for (let seed = 1; seed <= 60; seed++) expect(deal(deck, 3, rng(seed)).center, `seed ${seed}`).toContain("werewolf");
    expect(deckProblem(deck, 3, 3)).toBeNull();
    expect(deckProblem(deck.map(r => (r === "werewolf" ? "nomad" : r)), 3, 3)).toMatch(/Sire needs a Werewolf/);
  });
  it("the Keen-Eye may look at a player's card", () => {
    const at = (p: Plan) => of(night(state(["keeneye", "werewolf", "sage"], ["centaur", "sentry", "nomad"]), { 0: p }), 0, "pry");
    expect(at({ pry: pick(P(2)) })).toMatchObject([{ kind: "look", roles: ["sage"] }]);
    expect(at({ pry: skip }).filter(e => e.kind === "look")).toEqual([]);
  });
  it("the pack learns of the Sleeper, who learns nothing", () => {
    const log = night(state(["sleeper", "werewolf", "sage"], ["centaur", "sentry", "nomad"]));
    expect(of(log, 1, "pack")[0]).toMatchObject({ kind: "seats", seats: [0] });
    expect(log.filter(e => e.seat === 0)).toEqual([]);
  });
});

describe("the Centaurs who look", () => {
  it("Yokemates learn each other, as one group", () => {
    const log = night(state(["yokemate", "sage", "yokemate"], ["centaur", "sentry", "yokemate"]));
    expect(of(log, 0, "yoke")).toMatchObject([{ seats: [2] }]);
    expect(of(log, 2, "yoke")).toMatchObject([{ seats: [0] }]);
    expect(canUnpack("yoke", ["yokemate", "yokemate"])).toBe(false);
  });
  it("the Stargazer looks at a player's card or at two centre cards, never both, even where steps are mandatory", () => {
    for (const rules of [{}, { mandatorySteps: true }]) {
      const looks = (p: Plan) => night(state(["stargazer", "werewolf", "rustler"], ["centaur", "sentry", "nomad"], rules), { 0: p }).filter(e => e.seat === 0 && e.ev.kind === "look").map(e => (e.ev as { roles?: RoleId[] }).roles);
      expect(looks({ player: pick(P(1)), centre: pick(C(0), C(1)) })).toEqual([["werewolf"]]);
      expect(looks({ player: skip, centre: pick(C(0), C(1)) })).toEqual([["centaur", "sentry"]]);
    }
  });
  it("the Dewreader learns who looked at or moved a card, not what they did", () => {
    const log = night(state(["dewreader", "sage", "wrangler", "yearling", "nightmare"], ["centaur", "sentry", "werewolf"]), { 1: { read: pick(P(3)) }, 2: { wrangle: pick(P(3), P(4)) } });
    expect(of(log, 0, "dew")).toMatchObject([{ kind: "seats", seats: [1, 2, 4] }]);
  });
  it("the Night Mare sees her own card as it ends", () => {
    const log = night(state(["nightmare", "werewolf", "wrangler"], ["centaur", "sentry", "nomad"]), { 2: { wrangle: pick(P(0), P(1)) } });
    expect(of(log, 0, "wake")).toMatchObject([{ kind: "look", roles: ["werewolf"] }]);
  });
  it("the Groom sees the cards of those dealt a seer, as they end, and a Moonsage among them", () => {
    const log = night(state(["groom", "moonsage", "werewolf", "wrangler", "centaur"], ["stargazer", "sentry", "nomad"]), { 3: { wrangle: pick(P(2), P(4)) } });
    expect(of(log, 0, "tend")).toMatchObject([{ kind: "look", slots: [P(1), P(4)], roles: ["sage", "werewolf"] }]);
  });
  it("the Torchbearer shows everyone a Centaur's card at dawn, and only the Torchbearer a Werewolf's", () => {
    const at = (seat: number) => { const s = state(["torchbearer", "werewolf", "sage"], ["centaur", "sentry", "nomad"]); const log = night(s, { 0: { unmask: pick(P(seat)) } }); return { s, log }; };
    const sage = at(2);
    expect(of(sage.log, 0, "unmask")).toMatchObject([{ kind: "look", roles: ["sage"] }, { kind: "reveal", seat: 2, role: "sage", shown: true }]);
    expect(visibleRevealed({ ...sage.s, dawn: false })).toEqual([]);
    expect(sage.s.revealed).toEqual([{ seat: 2, role: "sage" }]);
    expect(at(1).s.revealed).toBeUndefined();
  });
  it("the Brumby swaps any two players' cards, its own included, or none", () => {
    const at = (p: Plan) => { const s = state(["brumby", "werewolf", "sage"], ["centaur", "sentry", "nomad"]); night(s, { 0: p }); return s.cards; };
    expect(at({ bolt: pick(P(1), P(2)) })).toEqual(["brumby", "sage", "werewolf"]);
    expect(at({ bolt: pick(P(0), P(1)) })).toEqual(["werewolf", "brumby", "sage"]);
    expect(at({ bolt: skip })).toEqual(["brumby", "werewolf", "sage"]);
  });
});

describe("the Robber, the Witch and the Troublemaker, exactly as in One Night", () => {
  const at = (role: RoleId, p: Plan) => { const s = state([role, "werewolf", "sage"], ["centaur", "sentry", "nomad"]); const log = night(s, { 0: p }).filter(e => e.seat === 0); return { cards: s.cards, centre: s.center, looks: log.flatMap(e => (e.ev.kind === "look" ? [e.ev.roles] : [])), swaps: log.filter(e => e.ev.kind === "swap").length }; };
  it("the Cutpurse may swap, and looks only if it did", () => {
    expect(at("cutpurse", { steal: pick(P(1)) })).toMatchObject({ cards: ["werewolf", "cutpurse", "sage"], looks: [["werewolf"]] });
    expect(at("cutpurse", { steal: skip })).toMatchObject({ cards: ["cutpurse", "werewolf", "sage"], looks: [], swaps: 0 });
  });
  it("the Ostler may look at a centre card; having looked, it must give the card to someone; otherwise nothing moves", () => {
    expect(at("ostler", { peek: pick(C(0)), stable: pick(P(1)) })).toMatchObject({ cards: ["ostler", "centaur", "sage"], centre: ["werewolf", "sentry", "nomad"], looks: [["centaur"]] });
    expect(at("ostler", { peek: pick(C(0)), stable: pick(P(0)) }).cards[0]).toBe("centaur");
    expect(at("ostler", { peek: skip, stable: pick(P(1)) })).toMatchObject({ cards: ["ostler", "werewolf", "sage"], looks: [], swaps: 0 });
    expect(at("ostler", { peek: skip })).toMatchObject({ cards: ["ostler", "werewolf", "sage"], swaps: 0 }); // no rule for the gift: still nothing
    expect(at("ostler", { peek: pick(C(0)) }).swaps).toBe(1); // looked, no rule for the gift: a random player gets it
    expect(ROLE.ostler.steps![1].optional).toBeUndefined();
  });
  it("the Wrangler may swap two other players' cards, never its own, unseen", () => {
    expect(at("wrangler", { wrangle: pick(P(1), P(2)) })).toMatchObject({ cards: ["wrangler", "sage", "werewolf"], looks: [] });
    expect(at("wrangler", { wrangle: skip }).swaps).toBe(0);
  });
});

describe("the powers at the vote", () => {
  it("whoever would fall but is safe is replaced by the next most voted, with at least two votes", () => {
    expect(resolveVote(["stalwart", "werewolf", "sage", "centaur", "rustler", "nomad"], [1, 0, 0, 0, 1, 2]).deaths).toEqual([1]);
    expect(resolveVote(["stalwart", "werewolf", "sage", "centaur"], [1, 0, 0, 0]).deaths).toEqual([]); // one vote is not enough
    expect(resolveVote(["warder", "werewolf", "sage", "centaur", "rustler", "nomad"], [2, 2, 1, 2, 1, 0]).deaths).toEqual([1]);
    expect(resolveVote(["stalwart", "werewolf", "sage", "centaur"], [1, 0, 1, 0]).deaths).toEqual([1]); // tied with someone who can fall: only they do
  });
  it("the Mule takes its target down, and its own fall is free if that was a Werewolf", () => {
    const cards: RoleId[] = ["mule", "werewolf", "sage", "centaur"];
    expect(resolveVote(cards, [1, 0, 0, 0])).toMatchObject({ deaths: [0, 1], winningTeam: "centaur" });
    expect(resolveVote(cards, [2, 0, 0, 0])).toMatchObject({ deaths: [0, 2], winningTeam: "werewolf" });
  });
  it("a Werewolf's vote turns the Moonstruck into a Werewolf; anyone else's does not", () => {
    const cards: RoleId[] = ["moonstruck", "werewolf", "sage", "centaur"];
    const turned = resolveVote(cards, [2, 0, 0, 0]);
    expect(turned).toMatchObject({ deaths: [0], moonstruck: [0], winningTeam: "centaur" });
    expect(turned.teams[0]).toBe("werewolf");
    const not = resolveVote(cards, [2, 2, 0, 0]);
    expect(not.moonstruck).toBeUndefined();
    expect(not.teams[0]).toBe("centaur");
    expect(resolveVote(["moonstruck", "whisperer", "werewolf", "centaur"], [1, 0, 3, 1]).moonstruck).toBeUndefined(); // an ally is no Werewolf
  });
});
