import { describe, expect, it } from "vitest";
import { availability, COMMAND, COMMANDS, HOME_CONTEXT, mcpAccess, toolDefinitions } from "./commands";
import { actingRole, advance, cardAt, copierOptions, countLine, dawn, daySwap, deal, dealFixed, decisionCount, deckProblem, freshProgress, heldRoles, inform, isPhoenix, legalTargets, nightTurns, publicMarks, randomDecision, resolvePlan, resolveVote, runTurn, secureRng, seededRng, shapeOf, shuffle, turnKey, uncovered, validDecision, validPlan, visibleShown, type GameState, type LogEntry, type NightInfo, type NightSeat, type Plan, type StepPlan } from "./engine";
import { NIGHT_ACTION } from "./nightActions";
import { ownActions } from "./nightOrder";
import { actsOnCard, CENTER_MAX, CENTER_MIN, legalRoles, recommendedDeck, ROLE, ROLES, type RoleId, type Slot } from "./roles";
import { DEFAULT_RULES, describeRules, LEGACY_RULES, RULE_DEFS, ruleValueProblem, rulesOf, type Rules } from "./settings";
import { describe as say, noiseNote, revealHidden } from "./text";

const rng = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const P = (i: number): Slot => ({ k: "p", i });
const C = (i: number): Slot => ({ k: "c", i });
const state = (dealt: string[], center: string[], rules: Partial<Rules> = {}): GameState => dealFixed([...dealt, ...center], dealt.length, rules);
const T = { players: 4, center: 3 };
const pick = (...targets: Slot[]) => ({ kind: "pick" as const, targets });
const always = (...targets: Slot[]): StepPlan => ({ branches: [], otherwise: pick(...targets) });
const decide = (d: StepPlan["otherwise"]): StepPlan => ({ branches: [], otherwise: d });
const names = { players: ["Ada", "Bo", "Cy", "Di", "Ed", "Fy", "Gus"].map(name => ({ name })) };
/** Runs one actor's whole script with this plan, forcing nothing. */
const act = (s: GameState, seat: number, plan: Plan = {}, turn = 1, history: LogEntry[] = []) => advance(s, seat, plan, freshProgress(), turn, rng(), { history });
/** Runs the whole night in wake order with these plans (undecided steps forced at random), then dawn. */
function night(s: GameState, plans: Record<number, Plan> = {}, seed = 7, adoptPlans: Record<number, Record<string, Plan>> = {}): LogEntry[] {
  const log: LogEntry[] = [];
  const r = rng(seed);
  const seats: NightSeat[] = s.dealt.map((_, i) => ({ plan: plans[i] ?? {}, progress: freshProgress(), adoptPlans: adoptPlans[i] ?? {} }));
  nightTurns([...s.dealt, ...s.dealtCenter]).forEach((role, turn) => log.push(...runTurn(s, role, seats, turn + 1, r, log, { force: true })));
  log.push(...dawn(s, [...s.dealt, ...s.dealtCenter], 99, r));
  return log;
}

describe("deal", () => {
  it("deals every card once, the rest to the centre, for any centre size", () => {
    for (let c = CENTER_MIN; c <= CENTER_MAX; c++) {
      const deck = recommendedDeck(5, c);
      const s = deal(deck, 5, rng());
      expect(s.dealt).toHaveLength(5);
      expect(s.center).toHaveLength(c);
      expect(s.dealtCenter).toEqual(s.center);
      expect([...s.dealt, ...s.center].sort()).toEqual([...deck].sort());
    }
  });
  it("gives every night role in the deck one turn, in wake order, dealt or not", () => {
    // An entry of the night is a night action (shared/nightActions.ts); the pack wakes once, as one group action.
    expect(nightTurns(["centaur", "sentry", "werewolf", "werewolf", "farrier", "sage", "chiron"])).toEqual(["pack", "scent", "read", "glance", "shoe", "watch"]);
    expect(nightTurns(ROLES.map(r => r.id))).toEqual(["glean", "echo", "brood", "kin", "lure", "brand", "stoke", "carry", "pack", "allies", "yoke", "scent", "glamour", "wisp", "track", "veil", "fog", "mirage", "sire", "egg", "read", "pry", "stargaze", "apprentice", "turn", "compare", "attest", "glance", "proclaim", "forge", "poach", "rustle", "steal", "lift", "jostle", "drift", "wander", "shoe", "stable", "wrangle", "bolt", "matchmake", "stampede", "count", "den", "bond", "lateswap", "watch", "picket", "bite", "flank", "wake", "tend", "unmask", "dew", "listen"]);
    // A twin acts in its original's turn: one public turn for the pair, and the original's turn even if only the twin is in the deck.
    expect(nightTurns(["sage", "moonsage", "centaur"])).toEqual(["allies", "read", "glance"]);
    expect(nightTurns(["moonsage", "centaur"])).toEqual(["allies", "read", "glance"]);
  });
  it("retires Sagittarius, the Augur, the Hybrid and the Wildwood creatures; the Pyre is a team, Cuckoo, Oxpecker, Old Nag and Gadfly are loners", () => {
    for (const id of ["sagittarius", "augur", "hybrid", "sporeling", "moth", "elderbark"]) expect(ROLE[id]).toBeUndefined();
    expect(ROLES.filter(r => r.team === "pyre").map(r => r.id)).toEqual(["phoenix", "kindler", "lure", "falsewitness", "embercarrier", "heavyhand", "heir", "brander", "stoker", "firefly"]);
    expect(ROLES.filter(r => r.team === "loner").map(r => r.id)).toEqual(["cuckoo", "oxpecker", "oldnag", "gadfly"]);
    expect(ROLES.every(r => r.max >= 12)).toBe(true); // any number of copies of any card
    // Every Kindler kind (and the Phoenix) acts in one shared turn, so the timetable never tells them apart.
    expect(nightTurns(["phoenix", "lure", "heir", "centaur"])).toEqual(["brood", "kin", "lure", "glance"]);
  });
  it("recommends a valid deck for 3 to 12 players and 3 to 6 centre cards", () => {
    for (let n = 3; n <= 12; n++) for (let c = CENTER_MIN; c <= CENTER_MAX; c++) expect(deckProblem(recommendedDeck(n, c), n, c), `${n}p ${c}c`).toBeNull();
  });
  it("explains a deck of the wrong size by players and centre cards", () => {
    expect(deckProblem(recommendedDeck(4, 3), 4, 5)).toMatch(/needs 9 cards: 4 players and 5 in the centre/);
  });
  it("checks the roster's deck rules: Forger needs a Herald and dawn proclamations; Moon-Thief needs the table size", () => {
    const base = ["werewolf", "sage", "centaur", "centaur", "rustler", "sentry", "chiron"];
    expect(deckProblem([...base, "forger"], 5, 3)).toMatch(/Forger needs a Herald/);
    expect(deckProblem([...base.slice(1), "forger", "herald"], 5, 3)).toBeNull();
    expect(deckProblem([...base.slice(1), "forger", "herald"], 5, 3, { dawnProclamations: false })).toMatch(/Proclamations at dawn/);
    // The evidence amendment: every public artefact must be one a defector could have made.
    expect(deckProblem([...base.slice(1), "sentry", "herald"], 5, 3)).toMatch(/Herald needs a Forger/);
    expect(deckProblem([...base.slice(1), "sentry", "paleherald"], 5, 3)).toMatch(/Herald needs a Forger/);
    expect(deckProblem([...base.slice(1), "sentry", "signet"], 5, 3)).toMatch(/forges seals/);
    expect(deckProblem([...base.slice(1), "notary", "falsewitness"], 5, 3)).toBeNull();
    expect(deckProblem([...base.slice(1), "signet", "counterfeiter"], 5, 3)).toBeNull();
    expect(deckProblem([...base, "moonthief"], 5, 3)).toBeNull(); // the day swap is off by default
    expect(deckProblem([...base, "moonthief"], 5, 3, { daySwap: true })).toMatch(/Moon-Thief needs 7 or more/);
    expect(deckProblem([...base, "moonthief"], 5, 3, { daySwap: true, thiefMinPlayers: 5 })).toBeNull();
    expect(deckProblem(["glamour", "glamour", "glamour", "sage", "sage", "sage", "centaur", "centaur"], 5, 3)).toBeNull();
  });
  it("seeds deals repeatably, and the secure generator stays in [0, 1)", () => {
    const deck = recommendedDeck(7, 4);
    expect(deal(deck, 7, seededRng(42)).dealt).toEqual(deal(deck, 7, seededRng(42)).dealt);
    expect(deal(deck, 7, seededRng(42)).dealt).not.toEqual(deal(deck, 7, seededRng(43)).dealt);
    for (let i = 0; i < 1000; i++) { const x = secureRng(); expect(x >= 0 && x < 1).toBe(true); }
  });
  it("shuffles uniformly: both wolves land in the centre at the rate chance says", () => {
    const deck = ["werewolf", "werewolf", "sage", "centaur", "centaur", "herald", "rustler", "sentry"];
    let both = 0;
    const N = 40000;
    for (let g = 0; g < N; g++) if (deal(deck, 5, secureRng).center.filter(r => r === "werewolf").length === 2) both++;
    expect(both / N).toBeCloseTo(3 / 28, 1.5);
  });
});

describe("rule settings", () => {
  it("defaults to the synthesis's recommendation and fills in what is missing or invalid", () => {
    expect(rulesOf(undefined)).toEqual(DEFAULT_RULES);
    expect(rulesOf({ bloodPrice: false, census: "nonsense", thiefMinPlayers: 99 })).toEqual({ ...DEFAULT_RULES, bloodPrice: false });
    expect(DEFAULT_RULES).toMatchObject({ bloodPrice: true, census: "all", dawnProclamations: true, burningDeniesWolves: true, phoenixKnowsKindlers: false, pyreFallback: "kindler" });
    expect(LEGACY_RULES).toEqual({ bloodPrice: false, census: "off", dawnProclamations: false });
  });
  it("describes every rule in one sentence and validates values", () => {
    expect(describeRules(DEFAULT_RULES).map(r => r.rule)).toEqual(RULE_DEFS.map(r => r.id));
    expect(describeRules({ ...DEFAULT_RULES, bloodPrice: false })[0]).toMatchObject({ isDefault: false, means: expect.stringMatching(/at least one Werewolf/) });
    expect(ruleValueProblem("bloodPrice", "yes")).toMatch(/true or false/);
    expect(ruleValueProblem("census", "three")).toBeNull();
    expect(ruleValueProblem("thiefMinPlayers", 2)).toMatch(/from 3 to 12/);
    expect(ruleValueProblem("nope", 1)).toMatch(/no rule/);
  });
});

describe("plans", () => {
  const plan: StepPlan = { branches: [{ roles: ["werewolf", "whisperer"], decision: pick(P(0)) }], otherwise: pick(P(1)) };
  it("takes the first branch naming the seen card, else the otherwise decision", () => {
    expect(resolvePlan(plan, ["werewolf"])).toEqual(pick(P(0)));
    expect(resolvePlan(plan, ["centaur"])).toEqual(pick(P(1)));
    expect(resolvePlan({ branches: plan.branches }, ["centaur"])).toBeUndefined();
  });
  it("reports the outcomes a plan leaves open", () => {
    expect(uncovered({ branches: plan.branches }, ["werewolf", "centaur", "sage"])).toEqual(["centaur", "sage"]);
    expect(uncovered(plan, ["werewolf", "centaur"])).toEqual([]);
  });
  it("rejects illegal targets, wrong target counts and conditions on a step with nothing to see", () => {
    expect(validPlan(ROLE.sage, "read", 0, T, always(P(0)))).toMatch(/not allowed/);
    expect(validPlan(ROLE.sage, "read", 0, T, { branches: [{ roles: ["werewolf"], decision: pick(P(1)) }] })).toMatch(/conditional/);
    expect(validPlan(ROLE.farrier, "shoe", 0, T, plan)).toBeNull();
    expect(validPlan(ROLE.farrier, "shoe", 0, T, always(P(2)))).toMatch(/not allowed/);
    expect(validPlan(ROLE.spooker, "stampede", 0, T, always(P(1), C(0)))).toMatch(/Choose 3/);
    expect(validPlan(ROLE.spooker, "stampede", 0, T, always(P(1), C(0), C(0)))).toMatch(/different/);
  });
  it("lets the Farrier shoe only themselves or the seat clockwise", () => {
    expect(legalTargets(ROLE.farrier.steps![1], 3, T)).toEqual([P(3), P(0)]);
  });
  it("checks named roles: a pick with a role, or a role alone, from the legal roles", () => {
    const deck = ["glamour", "werewolf", "sage", "herald", "centaur", "biter", "eavesdropper"];
    const shape = { players: 4, center: 3, deck };
    const g = ROLE.glamour.steps![1], listen = ROLE.eavesdropper.steps![1];
    expect(validDecision(g, 0, shape, { kind: "pick", targets: [P(1)], role: "sage" })).toBeNull();
    expect(validDecision(g, 0, shape, { kind: "pick", targets: [C(2)], role: "rustler" })).toMatch(/cannot name Rustler/);
    expect(validDecision(g, 0, shape, pick(P(1)))).toMatch(/Name a role/);
    expect(validDecision(listen, 0, shape, { kind: "name", role: "sage" }, "eavesdropper")).toBeNull();
    expect(validDecision(listen, 0, shape, { kind: "name", role: "biter" }, "eavesdropper")).toMatch(/cannot name Biter/);
    expect(validDecision(listen, 0, shape, pick(P(1)))).toMatch(/takes a role only/);
    expect(legalRoles(listen, deck, "eavesdropper")).toEqual(["sage", "herald", "centaur"]);
    for (let seed = 1; seed < 20; seed++) {
      expect(validDecision(g, 0, shape, randomDecision(g, 0, shape, rng(seed)))).toBeNull();
      expect(validDecision(listen, 0, shape, randomDecision(listen, 0, shape, rng(seed), "eavesdropper"), "eavesdropper")).toBeNull();
    }
  });
});

describe("night", () => {
  it("runs a fully queued conditional plan in one go, and records the branch it took", () => {
    const s = state(["farrier", "centaur", "sage"], ["werewolf", "centaur", "herald"]);
    const plan: Plan = { peek: always(C(0)), shoe: { branches: [{ roles: ["werewolf"], decision: pick(P(1)) }], otherwise: pick(P(0)) } };
    const p = freshProgress();
    const log = advance(s, 0, plan, p, 3, rng());
    expect(p.done).toBe(true);
    expect(s.cards[1]).toBe("werewolf");
    expect(s.center[0]).toBe("centaur");
    expect(log.map(e => e.ev.kind)).toEqual(["look", "swap"]);
    expect(log[1].cond).toEqual({ saw: ["werewolf"], branch: ["werewolf"] });
    expect(say(log[1], names, 0)).toMatch(/your plan for having seen Werewolf: the branch for Werewolf/);
    expect(s.moved.sort()).toEqual(["c0", "p1"]);
  });
  it("stops at an undecided step and forces a random legal move when told to", () => {
    const s = state(["rustler", "werewolf", "sage"], ["centaur", "centaur", "herald"]);
    const p = freshProgress();
    expect(advance(s, 0, { peek: always(P(1)) }, p, 2, rng())).toHaveLength(1);
    expect(p).toMatchObject({ step: 1, done: false, seen: { peek: ["werewolf"] } });
    const forced = advance(s, 0, {}, p, 2, rng(), { force: true });
    expect(p.done).toBe(true);
    expect(forced.every(e => e.via === "forced")).toBe(true);
  });
  it("Blood Price counts the condemned: a wolf bloc's tie no longer wins, a Centaur hedge still costs", () => {
    // 6 seats: 0,2,4 hold wolf-team cards (bloc), 1,3,5 Centaurs. Bloc votes seat 1, Centaurs vote seat 0: 3-3 tie.
    const cards = ["werewolf", "sage", "werewolf", "rustler", "moonsage", "herder"] as RoleId[];
    const bloc = [1, 0, 1, 0, 1, 0];
    expect(resolveVote(cards, bloc).winningTeam).toBe("werewolf");
    const ruled = resolveVote(cards, bloc, { rules: { bloodPriceCondemned: true } });
    expect(ruled.winningTeam).toBe("centaur");
    expect(ruled.deaths).toEqual([0, 1]);
    expect(ruled.notes.join(" ")).toMatch(/counts the condemned/);
    // One Centaur (seat 3) joins the bloc on seat 1: seat 1 is condemned by a non-wolf, the tie is a wolf win again.
    expect(resolveVote(cards, [1, 0, 1, 1, 1, 0], { rules: { bloodPriceCondemned: true } }).winningTeam).toBe("werewolf");
    // A Centaur hedge (Centaurs split between wolf 0 and Centaur 3) still costs the Centaurs.
    const hedge = resolveVote(cards, [3, 0, 5, 3, 1, 0], { rules: { bloodPriceCondemned: true } });
    expect(hedge.deaths).toEqual([0, 3]);
    expect(hedge.winningTeam).toBe("werewolf");
  });
  it("kindlerDeathVoids: a Kindler's elimination with the Phoenix held voids the main result instead of a wolf win", () => {
    const cards = ["werewolf", "lure", "phoenix", "sage", "centaur"] as RoleId[];
    const votes = [1, 0, 1, 1, 1]; // seat 1 (Lure) eliminated
    expect(resolveVote(cards, votes).winningTeam).toBe("werewolf");
    const ruled = resolveVote(cards, votes, { rules: { kindlerDeathVoids: true } });
    expect(ruled.winningTeam).toBe("nobody");
    expect(ruled.winners).toEqual([]);
    expect(ruled.headline).toMatch(/Kindler of the Pyre was eliminated/);
    // A Werewolf eliminated alongside: Blood Price as usual (Centaurs win).
    expect(resolveVote(cards, [1, 0, 0, 0, 1], { rules: { kindlerDeathVoids: true } }).winningTeam).toBe("centaur");
  });
  it("a burning after a Blood Price tie reads cleanly (no dangling 'under the Blood Price the')", () => {
    const cards = ["sage", "phoenix", "werewolf", "lure", "herder", "sentry"] as RoleId[];
    const r = resolveVote(cards, [2, 0, 1, 0, 1, 2]); // 2-2-2: Sage, Phoenix and Werewolf fall
    expect(r.winningTeam).toBe("nobody");
    expect(r.headline).toBe("A Werewolf fell (the Werewolf), but so did a Centaur-team card (the Sage), 1 to 1. A Phoenix burned, so the Pyre wins and the Werewolf team is denied.");
  });
  it("a copier's pre-copy options come from the deck, never the deal", () => {
    const deck = ["gleaner", "werewolf", "werewolf", "sage", "rustler", "centaur", "sentry", "herder"] as RoleId[];
    expect(copierOptions(deck, "gleaner")).toEqual(["werewolf", "sage", "rustler", "centaur", "sentry", "herder"]);
    expect(copierOptions([...deck].reverse(), "gleaner").sort()).toEqual(copierOptions(deck, "gleaner").sort());
  });
  it("lureSparesPhoenix: a Lure's dress on the Phoenix-dealt card does not happen; any other card is still dressed", () => {
    const s = state(["lure", "phoenix", "sage"], ["werewolf", "centaur", "rustler"], { lureSparesPhoenix: true });
    const dress = (t: Slot) => ({ lure: { branches: [], otherwise: { kind: "pick" as const, targets: [t], role: "werewolf" as RoleId } } });
    const blocked = act(s, 0, dress(P(1)), 0);
    expect(blocked.some(e => e.ev.kind === "void" && /may not dress the card dealt as the Phoenix/.test((e.ev as { why: string }).why))).toBe(true);
    expect(Object.keys(s.tokens)).toHaveLength(0);
    const ok = state(["lure", "phoenix", "sage"], ["werewolf", "centaur", "rustler"], { lureSparesPhoenix: true });
    act(ok, 0, dress(P(2)), 0);
    expect(Object.values(ok.tokens).some(t => t.distort === "werewolf")).toBe(true);
  });
  it("census allButOne leaves one centre role out; pack covers give each pack seat a different centre Centaur role", () => {
    const s = state(["werewolf", "sage", "werewolf", "centaur"], ["rustler", "centaur", "sentry"], { census: "allButOne", packCovers: true });
    const a = act(s, 0, {}), b = act(s, 2, {});
    const ca = a.find(e => e.ev.kind === "census")!.ev as { roles: string[]; of: number; covers: { seat: number; role: string | null }[] };
    const cb = b.find(e => e.ev.kind === "census")!.ev as typeof ca;
    expect(ca.roles).toHaveLength(2);
    expect(ca.of).toBe(3);
    expect(ca.covers).toEqual(cb.covers);
    expect(ca.covers.map(c => c.seat)).toEqual([0, 2]);
    expect(new Set(ca.covers.map(c => c.role)).size).toBe(2);
    expect(ca.covers.every(c => ["centaur", "rustler", "sentry"].includes(c.role!))).toBe(true);
    expect(say(a.find(e => e.ev.kind === "census")!, names, 0)).toMatch(/2 of the 3 roles .* Pack covers .*you: /);
    // A duplicated role with a copy in a player's hand is never a cover (the honest holder would contest it).
    const dup = state(["werewolf", "centaur", "werewolf"], ["centaur", "rustler", "sentry"], { packCovers: true });
    const cd = act(dup, 0, {}).find(e => e.ev.kind === "census")!.ev as typeof ca;
    expect(cd.covers.map(c => c.role).sort()).toEqual(["rustler", "sentry"]);
    const off = act(state(["werewolf", "sage", "werewolf"], ["rustler", "centaur", "sentry"]), 0, {});
    expect(off.find(e => e.ev.kind === "census")!.ev).not.toHaveProperty("covers");
  });
  it("lets a lone pack card scent a team; in a pack the step does not happen, and a queued scent says so", () => {
    const lone = state(["werewolf", "sage", "centaur"], ["werewolf", "centaur", "herald"]);
    const log = act(lone, 0, { scent: always(P(1)) });
    expect(log.map(e => e.ev)).toEqual([{ kind: "seats", label: "The pack", seats: [] }, { kind: "census", roles: ["centaur", "herald", "werewolf"], of: 3 }, { kind: "look", slots: [P(1)], teams: ["centaur"] }]);
    const pack = state(["werewolf", "tracker", "sage"], ["herald", "centaur", "centaur"]);
    const p = freshProgress();
    const packLog = advance(pack, 0, { scent: always(P(2)) }, p, 1, rng());
    expect(packLog.map(e => e.ev.kind)).toEqual(["seats", "census", "void"]);
    expect(say(packLog[2], names, 0)).toMatch(/Alone: scent a player: did not happen, because another player was dealt a card of the pack/);
    expect(p.done).toBe(true);
    expect(act(pack, 1).map(e => e.ev)).toEqual([{ kind: "seats", label: "The pack", seats: [0] }, { kind: "census", roles: ["centaur", "centaur", "herald"], of: 3 }, { kind: "seats", label: "A scout", seats: [2], roles: ["sage"] }]);
    expect(act(state(["werewolf", "sage", "centaur"], ["werewolf", "centaur", "herald"]), 0).map(e => e.ev.kind)).toEqual(["seats", "census"]);
  });
  it("lets the Tracker find a scout (any Centaur card that learns at night, the Foal included) and name its card", () => {
    expect(["sage", "centaur", "herald", "herder", "rustler", "notary"].every(r => ROLE[r].tags.includes("scout"))).toBe(true);
    expect(["gleaner", "echo", "pickpocket", "chiron", "werewolf", "moonsage"].some(r => ROLE[r]?.tags.includes("scout"))).toBe(false);
    const s = state(["tracker", "pickpocket", "centaur"], ["werewolf", "sage", "herald"]);
    const ev = act(s, 0).map(e => e.ev).find(e => e.kind === "seats" && e.label === "A scout");
    expect(ev).toEqual({ kind: "seats", label: "A scout", seats: [2], roles: ["centaur"] });
    expect(say(act(s, 0).slice(-1)[0], names, 0)).toMatch(/A scout: .*dealt a Foal/);
  });
  it("lets the Stalking Horse wake with the pack and know exactly what a Werewolf knows", () => {
    const s = state(["werewolf", "stalkinghorse", "sage", "centaur"], ["herald", "centaur", "rustler"]);
    const wolf = act(s, 0).map(e => e.ev), horse = act(s, 1).map(e => e.ev);
    expect(wolf).toEqual([{ kind: "seats", label: "The pack", seats: [1] }, { kind: "census", roles: ["centaur", "herald", "rustler"], of: 3 }]);
    expect(horse).toEqual([{ kind: "seats", label: "The pack", seats: [0] }, wolf[1]]);
    expect(act(state(["whisperer", "stalkinghorse", "werewolf"], ["sage", "centaur", "herald"]), 0)[0].ev).toEqual({ kind: "seats", label: "The Werewolves (as dealt)", seats: [2] });
  });
  it("gives the census of the roles DEALT to the centre: all, three, or none, by table rule", () => {
    const dealt = ["werewolf", "rustler", "sage"], centre = ["werewolf", "centaur", "herald", "sentry", "farrier"];
    const s = state(dealt, centre);
    act(s, 1, { peek: always(P(0)), trade: decide({ kind: "do" }) }); // moves nothing in the centre, but census reads the deal anyway
    s.center[0] = "sage"; // as if a later move had changed the centre
    expect(act(s, 0)[1].ev).toEqual({ kind: "census", roles: ["centaur", "farrier", "herald", "sentry", "werewolf"], of: 5 });
    const three = act(state(dealt, centre, { census: "three" }), 0)[1].ev;
    expect(three).toMatchObject({ kind: "census", of: 5 });
    expect((three as { roles: string[] }).roles).toHaveLength(3);
    expect(act(state(dealt, centre, { census: "off" }), 0).map(e => e.ev.kind)).toEqual(["seats"]);
  });
  it("publishes proclamations at dawn by default, in random order, and at once under the legacy rule", () => {
    const s = state(["herald", "sage", "centaur"], ["werewolf", "werewolf", "rustler"]);
    expect(validPlan(ROLE.herald, "proclaim", 0, { players: 3, center: 3 }, always(C(0)))).toMatch(/Choose 2/);
    const ev = act(s, 0, { proclaim: always(C(0), C(1)) }, 4)[0];
    // Never one card's identity: "at least one of these two is a Werewolf", published as the Herald's.
    expect(s.shown).toEqual([{ slots: [C(0), C(1)], role: "werewolf", by: "herald", turn: 4, atDawn: true }]);
    expect(ev.ev).toEqual({ kind: "announce", slots: [C(0), C(1)], roles: ["werewolf"], atDawn: true });
    expect(visibleShown(s)).toEqual([]);
    dawn(s, [...s.dealt, ...s.dealtCenter], 9, rng());
    expect(visibleShown(s)).toHaveLength(1);
    const now = state(["herald", "sage", "centaur"], ["werewolf", "centaur", "rustler"], { dawnProclamations: false });
    act(now, 0, { proclaim: always(C(0), C(2)) }, 4);
    expect(visibleShown(now)).toHaveLength(1);
    expect(["werewolf", "rustler"]).toContain(now.shown[0].role);
    // A Pale Herald's proclamation is labelled the Herald's too: nothing tells them apart.
    const pale = state(["paleherald", "sage", "centaur"], ["werewolf", "centaur", "rustler"]);
    act(pale, 0, { proclaim: always(C(0), C(1)) }, 4);
    expect(pale.shown[0].by).toBe("herald");
  });
  it("stampedes three cards one place along, and the Herder counts wolves left in the centre", () => {
    const s = state(["spooker", "werewolf", "herder", "sage"], ["werewolf", "centaur", "tracker"]);
    act(s, 0, { stampede: always(P(1), C(1), P(3)) });
    expect(s.cards).toEqual(["spooker", "sage", "herder", "centaur"]);
    expect(s.center).toEqual(["werewolf", "werewolf", "tracker"]);
    expect(act(s, 2)[0].ev).toEqual({ kind: "count", label: "Werewolf cards in the centre", n: 3 });
  });
  it("lets the Sentry notice which nearby cards moved", () => {
    const s = state(["rustler", "sage", "sentry", "centaur"], ["werewolf", "centaur", "werewolf"]);
    act(s, 0, { peek: always(P(3)), trade: decide({ kind: "do" }) });
    expect(act(s, 2)[0].ev).toEqual({ kind: "moved", slots: [P(1), P(2), P(3)], moved: [false, false, true] });
  });
  it("gives every role with steps a script that can always be forced to the end, at every centre size", () => {
    for (const role of ROLES.filter(r => r.steps)) for (let c = CENTER_MIN; c <= CENTER_MAX; c++) for (let seed = 1; seed <= 5; seed++) {
      const centre = ["centaur", "sage", "herald", "chiron", "sentry", "rustler"].slice(0, c);
      const s = state([role.id, "centaur", "centaur", "werewolf"], [...centre]);
      const p = freshProgress();
      advance(s, 0, {}, p, 1, rng(seed), { force: true, history: [] });
      expect(p.done, role.id).toBe(true);
      expect([...s.cards, ...s.center].sort(), role.id).toEqual([...s.dealt, ...s.dealtCenter].sort());
    }
  });
  it("makes forced multi-target moves legal", () => {
    const d = randomDecision(NIGHT_ACTION.stampede.steps[0], 0, T, rng(3));
    expect(validPlan(ROLE.spooker, "stampede", 0, T, { branches: [], otherwise: d })).toBeNull();
  });
});

describe("Glamour", () => {
  const glam = (target: Slot, role: RoleId) => ({ glamour: decide({ kind: "pick", targets: [target], role }) });
  it("makes every look at the glamoured card show the named role, but not Werewolf-team looks or the Herder's count", () => {
    const s = state(["glamour", "sage", "herald", "herder", "biter"], ["werewolf", "centaur", "rustler"]);
    const g = act(s, 0, glam(P(3), "sage"));
    expect(g.map(e => e.ev.kind)).toEqual(["seats", "census", "distort"]);
    const read = act(s, 1, { read: always(P(3)) });
    expect(read[0].ev).toEqual({ kind: "look", slots: [P(3)], roles: ["sage"] });
    expect(read[0].hidden).toEqual({ truth: ["herder"] });
    expect(revealHidden(read[0], names)).toMatch(/truly Herder/);
    // A Werewolf-team look sees the truth.
    expect(act(s, 4, { sniff: always(P(3)), bite: decide({ kind: "skip" }) }).find(e => e.step === "sniff")!.ev).toEqual({ kind: "look", slots: [P(3)], roles: ["herder"] });
    // The Herder's count is not fooled by a glamour on a centre card.
    act(s, 0, glam(C(0), "centaur"));
    expect(act(s, 3)[0].ev).toMatchObject({ n: 1 });
  });
  it("fools a proclamation, and travels with the card when it moves", () => {
    const s = state(["glamour", "herald", "rustler", "sage"], ["werewolf", "centaur", "sentry"]);
    act(s, 0, glam(C(1), "werewolf"));
    const made = act(s, 1, { proclaim: always(C(1), C(2)) })[0];
    expect(made.hidden).toEqual({ cards: ["werewolf", "sentry"], truth: ["centaur", "sentry"] });
    expect(["werewolf", "sentry"]).toContain(s.shown[0].role);
    act(s, 0, glam(P(0), "centaur"));
    act(s, 2, { peek: always(P(0)), trade: decide({ kind: "do" }) }); // the Rustler takes the glamoured card
    expect(s.cards[2]).toBe("glamour");
    expect(s.tokens).toMatchObject({ p2: { distort: "centaur" } });
    expect(s.tokens.p0).toBeUndefined();
    expect(act(s, 3, { read: always(P(2)) })[0].ev).toMatchObject({ roles: ["centaur"] });
  });
  it("moves with a stampede too", () => {
    const s = state(["glamour", "spooker", "sage", "centaur"], ["werewolf", "centaur", "sentry"]);
    act(s, 0, glam(P(0), "sage"));
    act(s, 1, { stampede: always(P(0), C(2), P(3)) });
    expect(s.center[2]).toBe("glamour");
    expect(Object.keys(s.tokens)).toEqual(["c2"]);
  });
});

describe("Forger", () => {
  it("sees the Herald's proclamation, then forges one that is published with it at dawn, flagged only after the game", () => {
    const s = state(["herald", "forger", "sage"], ["werewolf", "werewolf", "rustler"]);
    act(s, 0, { proclaim: always(C(0), C(1)) }, 5);
    const f = act(s, 1, { forge: decide({ kind: "pick", targets: [C(1), C(2)], role: "sage" }) }, 6);
    expect(f.slice(1).map(e => e.ev)).toEqual([{ kind: "witness", by: "herald", slots: [C(0), C(1)], roles: ["werewolf"] }, { kind: "forge", slots: [C(1), C(2)], roles: ["sage"], as: "herald" }]);
    // The forgery is the same artefact as a real proclamation; only the hidden flag differs.
    expect(s.shown[1]).toEqual({ slots: [C(1), C(2)], role: "sage", by: "herald", turn: 6, atDawn: true, forged: true });
    expect(visibleShown(s)).toEqual([]);
    dawn(s, [...s.dealt, ...s.dealtCenter], 9, rng());
    expect(visibleShown(s).map(x => x.role).sort()).toEqual(["sage", "werewolf"]);
  });
  it("forges a pair of centre cards, and sees that nothing was proclaimed when the Herald is unheld", () => {
    const s = state(["forger", "sage", "centaur"], ["herald", "centaur", "rustler", "sentry", "chiron"]);
    expect(validPlan(ROLE.forger, "forge", 0, { players: 3, center: 5, deck: [...s.dealt, ...s.dealtCenter] }, decide({ kind: "pick", targets: [C(0)], role: "sage" }))).toMatch(/Choose 2/);
    expect(act(s, 0, { forge: decide({ kind: "pick", targets: [C(0), C(1)], role: "sage" }) })[1].ev).toEqual({ kind: "witness", by: "herald", slots: [], roles: [] });
    expect(s.shown).toHaveLength(1);
  });
});

describe("Eavesdropper", () => {
  const listen = (role: RoleId): Plan => ({ listen: decide({ kind: "name", role }) });
  it("copies everything the holder of the named role learned tonight, trades included", () => {
    const s = state(["rustler", "eavesdropper", "sage", "werewolf"], ["centaur", "herald", "sentry"]);
    const log = act(s, 0, { peek: always(P(3)), trade: decide({ kind: "skip" }) }, 2);
    const ev = act(s, 1, listen("rustler"), 9, log).find(e => e.step === "listen")!;
    expect(ev.ev).toEqual({ kind: "overhear", role: "rustler", copied: [{ step: "peek", ev: { kind: "look", slots: [P(3)], roles: ["werewolf"] } }, { step: "trade", ev: { kind: "skip" } }] });
    expect(ev.hidden).toEqual({ source: 0 });
    expect(say(ev, names, 1)).toMatch(/You overheard the Rustler: The Rustler looked at Di \(seat 3\)'s card: Werewolf. The Rustler chose: Keep mine/);
  });
  it("with two copies, copies the first holder clockwise of the Eavesdropper", () => {
    const s = state(["centaur", "eavesdropper", "sage", "centaur"], ["werewolf", "herald", "sentry"]);
    const log = [...act(s, 0, { glance: always(C(0)) }, 3), ...act(s, 3, { glance: always(C(1)) }, 3)];
    expect(act(s, 1, listen("centaur"), 9, log).find(e => e.step === "listen")!.hidden).toEqual({ source: 3 });
  });
  it("when nobody holds the role, gets a true ghost result from its own seat (moving nothing), or nothing under the rule", () => {
    const s = state(["eavesdropper", "sage", "centaur"], ["rustler", "herald", "sentry"]);
    const before = JSON.stringify([s.cards, s.center]);
    const e = act(s, 0, listen("rustler"), 9).find(x => x.step === "listen")!;
    expect(e.hidden).toEqual({ source: "ghost" });
    const copied = (e.ev as { copied: { step: string; ev: { kind: string; slots: Slot[] } }[] }).copied;
    expect(copied.map(c => c.ev.kind)).toEqual(["look"]);
    expect(copied[0].ev.slots[0].k === "p" && copied[0].ev.slots[0].i !== 0).toBe(true);
    expect(JSON.stringify([s.cards, s.center])).toBe(before);
    const herald = act(state(["eavesdropper", "sage", "centaur"], ["rustler", "herald", "sentry"]), 0, listen("herald"), 9).find(x => x.step === "listen")!;
    expect((herald.ev as { copied: { ev: { kind: string } }[] }).copied.map(c => c.ev.kind)).toEqual(["look"]); // a private look, no proclamation
    const off = state(["eavesdropper", "sage", "centaur"], ["rustler", "herald", "sentry"], { eavesdropGhost: false });
    expect(act(off, 0, listen("rustler"), 9).find(x => x.step === "listen")!.ev).toEqual({ kind: "overhear", role: "rustler", copied: [] });
  });
});

describe("Biter", () => {
  it("looks at the true card, bites conditionally, and the victim is told at dawn (with the seat, under the rule)", () => {
    const s = state(["biter", "sage", "centaur", "werewolf"], ["rustler", "herald", "sentry"]);
    const log = act(s, 0, { sniff: always(P(1)), bite: { branches: [{ roles: ["sage", "herald"], decision: { kind: "do" } }], otherwise: { kind: "skip" } } });
    expect(log.map(e => e.ev.kind)).toEqual(["seats", "census", "look", "bite"]);
    expect(s.bitten).toEqual([{ seat: 1, by: 0 }]);
    const notes = dawn(s, [...s.dealt, ...s.dealtCenter], 9, rng());
    expect(notes).toEqual([{ turn: 9, seat: 1, role: "sage", step: "dawn", via: "auto", ev: { kind: "bitten", by: 0 } }]);
    expect(say(notes[0], names, 1)).toMatch(/you were bitten by Ada \(seat 0\)\. You now win only with the Werewolf team\. You are not a Werewolf/);
    const quiet = state(["biter", "sage", "centaur"], ["rustler", "herald", "sentry"], { biteNamesBiter: false });
    act(quiet, 0, { sniff: always(P(1)), bite: decide({ kind: "do" }) });
    expect(dawn(quiet, [], 9, rng())[0].ev).toEqual({ kind: "bitten", by: null });
  });
  it("has no effect on a card already on the Werewolf team", () => {
    const s = state(["biter", "whisperer", "centaur"], ["rustler", "herald", "sentry"]);
    expect(act(s, 0, { sniff: always(P(1)), bite: decide({ kind: "do" }) }).slice(-1)[0].ev).toEqual({ kind: "bite", seat: 1, took: false });
    expect(s.bitten).toEqual([]);
  });
});

describe("creatures at night", () => {
  it("gathers the brood: every Kindler learns where the Phoenix was dealt and who the Kindlers are; the Phoenix only under the rule", () => {
    const s = state(["phoenix", "kindler", "lure", "werewolf", "sage"], ["heir", "centaur", "sentry"]);
    expect(act(s, 1).map(e => e.ev)).toEqual([{ kind: "seats", label: "The Phoenix (as dealt)", seats: [0] }, { kind: "seats", label: "Fellow Kindlers", seats: [2] }]);
    expect(act(s, 0)).toEqual([]);
    const told = state(["phoenix", "kindler", "lure", "werewolf", "sage"], ["heir", "centaur", "sentry"], { phoenixKnowsKindlers: true });
    expect(act(told, 0).map(e => e.ev)).toEqual([{ kind: "seats", label: "Your Kindlers", seats: [1, 2] }]);
  });
  it("lets the Lure dress the Phoenix as a Werewolf, so an honest read accuses it", () => {
    const s = state(["phoenix", "lure", "sage", "werewolf"], ["centaur", "herald", "sentry"]);
    act(s, 1, { lure: decide({ kind: "pick", targets: [P(0)], role: "werewolf" }) });
    expect(act(s, 2, { read: always(P(0)) })[0].ev).toMatchObject({ roles: ["werewolf"] });
  });
  it("turns an Heir's card into a Phoenix at dawn when no player holds one, and tells its holder", () => {
    const s = state(["heir", "sage", "werewolf"], ["phoenix", "centaur", "sentry"]);
    const notes = dawn(s, [], 9, rng());
    expect(notes).toEqual([{ turn: 9, seat: 0, role: "heir", step: "dawn", via: "auto", ev: { kind: "heir", role: "phoenix" } }]);
    expect(isPhoenix(s, 0)).toBe(true);
    const held = state(["heir", "phoenix", "werewolf"], ["sage", "centaur", "sentry"]);
    expect(dawn(held, [], 9, rng())).toEqual([]);
  });
  it("carries the ember at night: the Ember-Carrier blindly swaps two other players' cards in the brood's turn, before any talk", () => {
    const s = state(["embercarrier", "phoenix", "werewolf", "sage"], ["centaur", "herald", "sentry"]);
    const log = act(s, 0, { carry: always(P(1), P(3)) });
    expect(log.map(e => e.ev.kind)).toEqual(["seats", "seats", "swap"]);
    expect(s.cards).toEqual(["embercarrier", "sage", "werewolf", "phoenix"]);
    expect(ROLE.embercarrier.steps![1].optional).toBeUndefined();
    expect(turnKey("embercarrier")).toBe(turnKey("kindler"));
  });
  it("lays the Cuckoo's egg (public at dawn) and the Oxpecker's bond (private); an unheld Cuckoo's egg is laid at random", () => {
    const s = state(["cuckoo", "oxpecker", "sage", "werewolf"], ["herald", "centaur", "sentry"]);
    act(s, 0, { peek: always(P(3)), egg: always(P(2)) });
    act(s, 1, { bond: always(P(3)) });
    expect(s.marks).toEqual({ 0: 2, 1: 3 }); // keyed by card instance: seat s's dealt card is instance s
    expect(publicMarks(s)).toEqual([]);
    dawn(s, [...s.dealt, ...s.dealtCenter], 9, rng());
    expect(publicMarks(s)).toEqual([{ role: "cuckoo", seat: 2, label: "The egg" }]);
    const unheld = state(["sage", "centaur", "werewolf"], ["cuckoo", "herald", "sentry"]);
    const notes = dawn(unheld, [...unheld.dealt, ...unheld.dealtCenter], 9, rng());
    expect(notes[0]).toMatchObject({ seat: -1, role: "cuckoo", ev: { kind: "mark", unheld: true, public: true } });
    expect(unheld.marks[3]).toBeGreaterThanOrEqual(0); // the first centre card is instance 3
  });
  it("swaps two seats' cards (and card instances) for the Moon-Thief", () => {
    const s = state(["moonthief", "phoenix", "centaur", "sage"], ["werewolf", "herald", "sentry"]);
    expect(daySwap(s, 1, 2)).toEqual({ kind: "daySwap", a: 1, b: 2 });
    expect(s.cards).toEqual(["moonthief", "centaur", "phoenix", "sage"]);
    expect(s.inst).toEqual([0, 2, 1, 3]);
  });
  it("plays a whole night of the full ecosystem without breaking, at every seed", () => {
    for (let seed = 1; seed <= 40; seed++) {
      const deck = shuffle(["werewolf", "eavesdropper", "biter", "stalkinghorse", "sage", "herald", "centaur", "echo", "gleaner", "phoenix", "lure", "cuckoo", "oxpecker"], rng(seed));
      const s = dealFixed(deck, 7);
      night(s, {}, seed);
      expect(s.dawn).toBe(true);
      expect([...s.cards, ...s.center].sort()).toEqual([...deck].sort());
      expect(Object.keys(s.marks).length).toBeGreaterThanOrEqual(1);
      for (const c of ["echo", "gleaner"]) { const seat = s.dealt.indexOf(c); if (seat >= 0) expect(s.adopted[String(seat)], `${seed} ${c}`).toBeDefined(); }
    }
  });
});

describe("duplicates and card instances", () => {
  it("lets several holders of one role act in the same turn, each with their own result", () => {
    const s = state(["sage", "sage", "werewolf", "centaur"], ["herald", "centaur", "rustler"]);
    expect(act(s, 0, { read: always(P(2)) })[0].ev).toMatchObject({ roles: ["werewolf"] });
    expect(act(s, 1, { read: always(P(3)) })[0].ev).toMatchObject({ roles: ["centaur"] });
  });
  it("binds a mark to the card instance, so two Cuckoos' eggs stay apart wherever the cards go", () => {
    const s = state(["cuckoo", "cuckoo", "rustler", "sage", "werewolf"], ["herald", "centaur", "sentry"]);
    act(s, 0, { peek: always(P(3)), egg: always(P(3)) });
    act(s, 1, { peek: always(P(3)), egg: always(P(4)) });
    act(s, 2, { peek: always(P(0)), trade: decide({ kind: "do" }) }); // the first Cuckoo card goes to seat 2
    expect(s.inst).toEqual([2, 1, 0, 3, 4]);
    // seat 4 (werewolf) is voted out: only the holder of the SECOND Cuckoo card (instance 1, seat 1) wins by its egg.
    const o = resolveVote(s.cards, [4, 4, 4, 4, 0], { marks: s.marks, held: s.inst });
    expect(o.deaths).toEqual([4]);
    expect(o.winners).toContain(1);
    expect(o.winners).not.toContain(2);
  });
});

describe("shadow twins", () => {
  it("acts in its original's turn with the original's steps, truthfully", () => {
    const s = state(["moonsage", "sage", "werewolf", "centaur"], ["herald", "centaur", "rustler"]);
    expect(ownActions("moonsage")).toEqual(ownActions("sage"));
    expect(act(s, 0, { read: always(P(2)) })[1].ev).toEqual({ kind: "look", slots: [P(2)], roles: ["werewolf"] });
  });
  it("passes for its original under a look if it is that kind of twin, and counts as a Werewolf only if tagged", () => {
    const s = state(["sage", "moonsage", "duncentaur", "centaur"], ["herald", "centaur", "rustler"]);
    const read = (t: number) => act(dealFixed([...s.dealt, ...s.dealtCenter], 4), 0, { read: always(P(t)) })[0];
    expect(read(1).ev).toMatchObject({ roles: ["sage"] });
    expect(read(1).hidden).toEqual({ truth: ["moonsage"] });
    expect(read(2).ev).toMatchObject({ roles: ["duncentaur"] });
    expect(resolveVote(["moonsage", "centaur", "sage"], [1, 0, 0]).winningTeam).toBe("centaur"); // no wolf held: the ally stands in for one
    expect(resolveVote(["moonsage", "werewolf", "sage"], [1, 0, 0]).winningTeam).toBe("werewolf"); // a wolf held: an ally is no Werewolf
    expect(resolveVote(["duncentaur", "centaur", "sage"], [1, 0, 0]).winningTeam).toBe("centaur");
    expect(ROLE.moonsage.rules).toMatch(/not a Werewolf.*Sage's turn.*shows a Sage/);
  });
});

describe("card stealers", () => {
  it("Cutpurse and Drifter must swap, then see what they took; Pickpocket and Latecomer swap blind", () => {
    const s = state(["cutpurse", "pickpocket", "drifter", "latecomer", "werewolf"], ["herald", "centaur", "sentry"]);
    expect(act(s, 0, { steal: always(P(4)) }).map(e => e.ev)).toEqual([{ kind: "swap", a: P(0), b: P(4) }, { kind: "look", slots: [P(0)], roles: ["werewolf"] }]);
    expect(act(s, 1, { lift: always(P(0)) }).map(e => e.ev.kind)).toEqual(["swap"]);
    expect(act(s, 2, { drift: always(C(0)) }).map(e => e.ev)).toEqual([{ kind: "swap", a: P(2), b: C(0) }, { kind: "look", slots: [P(2)], roles: ["herald"] }]);
    expect(act(s, 3, { swap: always(P(2)) }).map(e => e.ev.kind)).toEqual(["swap"]);
    for (const r of ["cutpurse", "pickpocket", "drifter", "latecomer", "poacher"]) expect(ROLE[r].steps!.every(st => !st.optional), r).toBe(true);
  });
  it("the Wrangler must swap two other players' cards blind, keeping its own and its team", () => {
    const s = state(["wrangler", "sage", "werewolf", "centaur"], ["herald", "centaur", "sentry"]);
    expect(act(s, 0, { wrangle: always(P(1), P(2)) }).map(e => e.ev)).toEqual([{ kind: "swap", a: P(1), b: P(2) }]);
    expect(s.cards.slice(0, 4)).toEqual(["wrangler", "werewolf", "sage", "centaur"]);
    expect(ROLE.wrangler.steps!.every(st => !st.optional)).toBe(true);
    expect(ROLE.wrangler.steps![0].pick).toEqual({ pools: ["others"], count: 2 });
    expect(resolveVote(s.cards, [1, 0, 0, 1]).teams).toEqual(["centaur", "werewolf", "centaur", "centaur"]);
  });
  it("the Stablemate swaps blind with a neighbour only; the Nomad swaps blind with a centre card", () => {
    const s = state(["sage", "stablemate", "werewolf", "nomad"], ["herald", "centaur", "sentry"]);
    expect(legalTargets(ROLE.stablemate.steps![0], 1, shapeOf(s))).toEqual([P(0), P(2)]);
    expect(legalTargets(ROLE.stablemate.steps![0], 0, { players: 2, center: 3 })).toEqual([P(1)]); // one neighbour, not listed twice
    expect(act(s, 1, { jostle: always(P(2)) }).map(e => e.ev.kind)).toEqual(["swap"]);
    expect(s.cards.slice(0, 4)).toEqual(["sage", "werewolf", "stablemate", "nomad"]);
    expect(act(s, 3, { wander: always(C(1)) }).map(e => e.ev.kind)).toEqual(["swap"]);
    expect(cardAt(s, P(3))).toBe("centaur");
    expect(cardAt(s, C(1))).toBe("nomad");
    for (const r of ["stablemate", "nomad", "ostler"]) expect(ROLE[r].steps!.every(st => !st.optional), r).toBe(true);
  });
  it("the Ostler sees a centre card and must give it to any player, itself included", () => {
    const s = state(["ostler", "sage", "werewolf"], ["herald", "centaur", "sentry"]);
    expect(legalTargets(ROLE.ostler.steps![1], 0, shapeOf(s))).toEqual([P(0), P(1), P(2)]);
    expect(act(s, 0, { peek: always(C(1)), stable: always(P(2)) }).map(e => e.ev)).toEqual([{ kind: "look", slots: [C(1)], roles: ["centaur"] }, { kind: "swap", a: C(1), b: P(2) }]);
    expect(cardAt(s, P(2))).toBe("centaur");
    expect(cardAt(s, C(1))).toBe("werewolf");
    const t = state(["ostler", "sage", "werewolf"], ["herald", "centaur", "sentry"]);
    act(t, 0, { peek: always(C(0)), stable: always(P(0)) });
    expect(t.beliefs![0]).toBe("herald"); // it knows what it took
  });
  it("the Stalwart's holder cannot be eliminated; the others tied with them still fall", () => {
    expect(resolveVote(["stalwart", "werewolf", "sage"], [0, 0, 0]).deaths).toEqual([]);
    expect(resolveVote(["stalwart", "werewolf", "sage", "centaur"], [1, 0, 0, 1]).deaths).toEqual([1]);
    expect(resolveVote(["stalwart", "werewolf", "sage", "centaur"], [1, 0, 0, 1]).winningTeam).toBe("centaur");
  });
  it("the Den Keeper sees the cards of the players who believe they are Werewolves, as they are now", () => {
    // Believers: seat 1 (dealt a Werewolf, swapped away blind), seat 3 (the Rustler, traded for seat 6's Werewolf and saw
    // it), seat 4 (dealt a Werewolf, robbed without knowing), seat 5 (the Cutpurse, took seat 4's Werewolf and saw it),
    // seat 6 (dealt a Werewolf, traded away without knowing). Seat 2, the Pickpocket, swapped blind: it believes nothing.
    const s = state(["denkeeper", "werewolf", "pickpocket", "rustler", "werewolf", "cutpurse", "werewolf"], ["sage", "centaur", "sentry"]);
    act(s, 2, { lift: always(P(1)) }); // seat 1 now holds the Pickpocket, still believing Werewolf
    act(s, 3, { peek: always(P(6)), trade: decide({ kind: "do" }) }); // seat 3 holds the Werewolf, knowing it
    act(s, 5, { steal: always(P(4)) }); // the Cutpurse (seat 5) takes the Werewolf and sees it
    expect(s.beliefs).toEqual(["denkeeper", "werewolf", null, "werewolf", "werewolf", "werewolf", "werewolf"]);
    const den = act(s, 0)[1].ev;
    expect(den).toEqual({ kind: "look", slots: [P(1), P(3), P(4), P(5), P(6)], roles: ["pickpocket", "werewolf", "cutpurse", "werewolf", "rustler"] });
    expect(ROLE.denkeeper.team).toBe("werewolf");
    expect(ROLE.denkeeper.tags).not.toContain("wolf");
  });
  it("the Den Keeper finds no card when nobody believes they are a Werewolf", () => {
    const s = state(["denkeeper", "sage", "centaur"], ["werewolf", "werewolf", "sentry"]);
    expect(act(s, 0)[1].ev).toEqual({ kind: "look", slots: [], roles: [] });
    expect(say({ seat: 0, role: "denkeeper", step: "den", turn: 1, ev: { kind: "look", slots: [], roles: [] } } as unknown as LogEntry, { players: [] }, 0)).toMatch(/no card/);
  });
  it("the Poacher's swap carries the Werewolf team to its victim", () => {
    const s = state(["poacher", "sage", "werewolf"], ["herald", "centaur", "sentry"]);
    act(s, 0, { poach: always(P(1)) });
    expect(resolveVote(s.cards, [2, 2, 1]).teams).toEqual(["centaur", "werewolf", "werewolf"]);
  });
});

describe("distortion", () => {
  it("Will-o'-Wisp: a random wrong role, drawn once, the same for every look; the log keeps both", () => {
    const s = state(["wisp", "sage", "notary", "werewolf"], ["herald", "centaur", "sentry"]);
    const cast = act(s, 0, { wisp: always(P(3)) })[1];
    expect(cast.ev).toEqual({ kind: "distort", slot: P(3), role: null });
    const shown = cast.hidden!.role!;
    expect(shown).not.toBe("werewolf");
    expect(act(s, 1, { read: always(P(3)) })[0].ev).toMatchObject({ roles: [shown] });
    expect(act(s, 2, { read: always(P(3), P(1)) })[0].ev).toMatchObject({ roles: [shown, "sage"] });
  });
  it("Mistweaver: one viewer's centre looks show the named role; player reads, team-only looks too, and conditional plans follow what was seen", () => {
    const s = state(["mistweaver", "farrier", "centaur", "werewolf"], ["sage", "centaur", "sentry"]);
    act(s, 0, { veil: decide({ kind: "pick", targets: [P(1)], role: "werewolf" }) });
    // The Farrier sees a "Werewolf" in centre 3 (truly the Sentry) and its plan branches on that.
    const f = act(s, 1, { peek: always(C(2)), shoe: { branches: [{ roles: ["werewolf"], decision: { kind: "skip" } }], otherwise: pick(P(1)) } });
    expect(f[0].ev).toMatchObject({ roles: ["werewolf"] });
    expect(f[0].hidden).toEqual({ truth: ["sentry"] });
    expect(f[1].ev.kind).toBe("skip");
    expect(act(s, 2, { glance: always(C(2)) })[0].ev).toMatchObject({ roles: ["sentry"] }); // another viewer: the truth
  });
  it("Fogbank: a random wrong role at each centre look by its victim; the Werewolf team and the Herder's count see the truth", () => {
    const s = state(["fogbank", "centaur", "werewolf", "herder"], ["werewolf", "sage", "sentry"]);
    act(s, 0, { fog: always(P(1)) });
    expect((act(s, 1, { glance: always(C(0)) })[0].ev as { roles: string[] }).roles[0]).not.toBe("werewolf");
    s.veils["3"] = { role: "centaur" };
    expect(act(s, 3)[0].ev).toMatchObject({ n: 1 });
  });
  it("stacks in a fixed order: twin disguise, then the latest card distortion, then the viewer's veil", () => {
    const s = state(["glamour", "wisp", "centaur", "sage"], ["moonsage", "centaur", "sentry"]);
    s.tokens.c0 = { distort: "herald" };
    s.veils["2"] = { role: "rustler" };
    expect(act(s, 3, {}).length).toBe(0); // the Sage has not chosen yet
    expect(act(s, 2, { glance: always(C(0)) })[0].ev).toMatchObject({ roles: ["rustler"] });
    delete s.veils["2"];
    expect(act(dealFixed([...s.dealt, ...s.dealtCenter], 4), 2, { glance: always(C(0)) })[0].ev).toMatchObject({ roles: ["sage"] }); // twin passes
  });
});

describe("table rules for passivity", () => {
  it("makes optional steps mandatory under the rule: no skip in plans or in forced moves", () => {
    const s = state(["rustler", "sage", "werewolf"], ["herald", "centaur", "sentry"], { mandatorySteps: true });
    const shape = shapeOf(s);
    expect(validDecision(ROLE.rustler.steps![1], 0, shape, { kind: "skip" })).toMatch(/mandatory/);
    for (let seed = 1; seed < 50; seed++) expect(randomDecision(ROLE.rustler.steps![1], 0, shape, rng(seed)).kind).toBe("do");
  });
  it("forces a uniformly random move over every legal decision, multi-target and declining included", () => {
    const shape = { players: 4, center: 3 };
    const step = NIGHT_ACTION.stampede.steps[0];
    expect(decisionCount(step, 0, shape)).toBe(6 * 5 * 4);
    const farrier = ROLE.farrier.steps![1]; // two targets or decline: 3 options
    let skips = 0; const N = 30000, r = rng(11);
    for (let i = 0; i < N; i++) if (randomDecision(farrier, 0, shape, r).kind === "skip") skips++;
    expect(skips / N).toBeCloseTo(1 / 3, 1.5);
    const g = ROLE.glamour.steps![1], deck = ["glamour", "sage", "centaur", "werewolf", "herald", "sentry", "rustler"];
    expect(decisionCount(g, 0, { ...shape, deck })).toBe(7 * 7);
  });
});

describe("scenario replay", () => {
  it("a seeded night is fully deterministic: random distortions, ghost results, the unheld egg, forced moves and proclamation order", () => {
    const deck = ["wisp", "fogbank", "eavesdropper", "herald", "forger", "centaur", "rustler", "cuckoo", "sentry", "sage"];
    const run = () => {
      const s = dealFixed(deck, 6);
      const log: LogEntry[] = [];
      const seats: NightSeat[] = s.dealt.map(() => ({ plan: {}, progress: freshProgress() }));
      nightTurns(deck).forEach((role, turn) => log.push(...runTurn(s, role, seats, turn + 1, seededRng(1000 + turn), log, { force: true })));
      log.push(...dawn(s, deck, 99, seededRng(77)));
      return JSON.stringify({ log, shown: s.shown, marks: s.marks, cards: s.cards, center: s.center });
    };
    expect(run()).toBe(run());
  });
});

describe("copiers (adopt)", () => {
  const go = (dealt: string[], center: string[], plans: Record<number, Plan> = {}, adoptPlans: Record<number, Record<string, Plan>> = {}, rules = {}) => { const s = state(dealt, center, rules); const log = night(s, plans, 3, adoptPlans); return { s, log }; };
  it("Gleaner copies a centre card and acts in that role's turn with the plan queued for it", () => {
    const { s, log } = go(["gleaner", "werewolf", "centaur"], ["sage", "herald", "sentry"], { 0: { glean: always(C(0)) } }, { 0: { sage: { read: always(P(1)) } } });
    expect(s.adopted).toEqual({ 0: "sage" });
    const mine = log.filter(e => e.seat === 0).map(e => [e.role, e.ev.kind]);
    expect(mine).toEqual([["gleaner", "look"], ["gleaner", "adopt"], ["sage", "look"]]);
    expect(log.find(e => e.seat === 0 && e.role === "sage")!.ev).toMatchObject({ roles: ["werewolf"] });
    expect(actingRole(s, 0)).toBe("sage");
  });
  it("Echo copies a player's card; copying a Werewolf counts as one at the count, sees the pack, and the pack does not see it", () => {
    const { s, log } = go(["echo", "werewolf", "centaur", "sage"], ["herald", "centaur", "sentry"], { 0: { echo: always(P(1)) } });
    expect(s.adopted).toEqual({ 0: "werewolf" });
    expect(log.find(e => e.seat === 1 && e.ev.kind === "seats")!.ev).toMatchObject({ seats: [] }); // the pack does not learn the copier
    expect(log.find(e => e.seat === 0 && e.role === "werewolf" && e.ev.kind === "seats")!.ev).toMatchObject({ seats: [1] });
    expect(resolveVote(heldRoles(s), [1, 0, 0, 0]).winningTeam).toBe("centaur"); // the original Werewolf falls
    expect(resolveVote(heldRoles(s), [2, 0, 0, 0]).wolvesDown).toBe(1); // the copier itself counts as a Werewolf
  });
  it("copies the TRUE card under a distortion (the log keeps what was seen)", () => {
    // Every distortion card wakes after the copiers, so the distortion is laid by hand here.
    const s = state(["echo", "werewolf", "centaur"], ["sage", "herald", "sentry"]);
    s.tokens.p1 = { distort: "sage" };
    const log = act(s, 0, { echo: always(P(1)) });
    expect(log[0].ev).toMatchObject({ roles: ["sage"] });
    expect(log[0].hidden?.truth).toEqual(["werewolf"]);
    expect(log[1].ev).toEqual({ kind: "adopt", role: "werewolf" });
  });
  it("copying a role with no night action gives its powers and win, nothing more at night", () => {
    const { s } = go(["echo", "phoenix", "centaur"], ["sage", "herald", "kindler"], { 0: { echo: always(P(1)) } });
    expect(s.adopted["0"]).toBe("phoenix");
    expect(isPhoenix(s, 0)).toBe(true);
    const o = resolveVote(heldRoles(s), [1, 0, 0], { phoenix: s.inst.map(i => isPhoenix(s, i)) });
    expect(o).toMatchObject({ deaths: [0], burned: true, teams: ["pyre", "pyre", "centaur"] });
    expect(o.winners).toEqual([0, 1]);
  });
  it("copying a copier gives no action, only that card's team (no chain); copying a twin takes the twin", () => {
    const a = go(["gleaner", "echo", "werewolf"], ["herald", "sage", "sentry"], { 0: { glean: always(C(1)) }, 1: { echo: always(P(0)) } });
    expect(a.s.adopted).toEqual({ 0: "sage", 1: "gleaner" });
    expect(a.log.filter(e => e.seat === 1).map(e => e.ev.kind)).toEqual(["look", "adopt"]); // nothing further: it does not follow the Gleaner
    expect(ROLE[heldRoles(a.s)[1]].team).toBe("centaur");
    // Two copiers that copy each other: both become non-acting members of the other card's team, whatever the order.
    for (const order of [["echo"], ["echo#2", "echo#1"]]) {
      const s = dealFixed(["echo", "echo", "werewolf", "herald", "sage", "sentry"], 3, {}, order);
      const log = night(s, { 0: { echo: always(P(1)) }, 1: { echo: always(P(0)) } });
      expect(s.adopted).toEqual({ 0: "echo", 1: "echo" });
      expect(log.filter(e => e.seat < 2).map(e => e.ev.kind)).toEqual(["look", "adopt", "look", "adopt"]);
    }
    const b = go(["echo", "moonsage", "centaur"], ["herald", "werewolf", "sentry"], { 0: { echo: always(P(1)) } }).s;
    expect(b.adopted["0"]).toBe("moonsage");
    expect(heldRoles(b)[0]).toBe("moonsage");
  });
  it("the copy is on the card: if it moves, its new holder holds the copy; a look at it shows the copier's face", () => {
    const { s } = go(["echo", "rustler", "werewolf", "sage"], ["herald", "centaur", "sentry"], { 0: { echo: always(P(2)) }, 1: { peek: always(P(0)), trade: decide({ kind: "do" }) } });
    expect(s.cards[1]).toBe("echo");
    expect(heldRoles(s)[1]).toBe("werewolf");
    const read = act(s, 3, { read: always(P(1)) })[0].ev;
    expect(read).toMatchObject({ roles: ["echo"] });
  });
  it("copies of cards with per-card state get their own: a copied Cuckoo lays its own egg", () => {
    const { s } = go(["echo", "cuckoo", "sage", "werewolf"], ["herald", "centaur", "sentry"], { 0: { echo: always(P(1)) }, 1: { peek: always(P(2)), egg: always(P(2)) } }, { 0: { cuckoo: { peek: always(P(3)), egg: always(P(3)) } } });
    expect(s.marks).toEqual({ 0: 3, 1: 2 });
  });
  it("forced random moves cover every adopted step", () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = state(["echo", "rustler", "werewolf", "sage"], ["herald", "centaur", "sentry"]);
      const log = night(s, {}, seed);
      const became = s.adopted["0"];
      const steps = ROLE[became].steps?.filter(st => !st.onlyIfAlone).length ?? 0;
      expect(log.filter(e => e.seat === 0 && e.role === became).length, `${seed} ${became}`).toBeGreaterThanOrEqual(Math.min(1, steps));
    }
  });
});

describe("vote", () => {
  it("eliminates the most voted and gives the Centaurs the win over a dead wolf", () => {
    expect(resolveVote(["werewolf", "centaur", "sage"], [1, 0, 0])).toMatchObject({ deaths: [0], winningTeam: "centaur", winners: [1, 2] });
  });
  it("eliminates nobody when every seat has one vote, so the wolves win", () => {
    expect(resolveVote(["werewolf", "centaur", "sage"], [1, 2, 0])).toMatchObject({ deaths: [], winningTeam: "werewolf", winners: [0] });
  });
  it("needs the table's number of votes to eliminate", () => {
    const cards = ["werewolf", "centaur", "sage", "centaur", "centaur"];
    expect(resolveVote(cards, [1, 0, 0, 2, 3]).deaths).toEqual([0]);
    expect(resolveVote(cards, [1, 0, 0, 2, 3], { rules: { eliminationVotes: 3 } }).deaths).toEqual([]);
  });
  it("counts every wolf-tagged card as a Werewolf, but not the Stalking Horse or the allies", () => {
    for (const w of ["tracker", "glamour", "moonthief", "eavesdropper", "biter"]) expect(resolveVote([w, "centaur", "sage"], [1, 0, 0]).winningTeam, w).toBe("centaur");
    expect(resolveVote(["whisperer", "werewolf", "centaur"], [1, 0, 0])).toMatchObject({ deaths: [0], winners: [0, 1], winningTeam: "werewolf" });
  });
  it("counts Chiron's vote twice, by the card held", () => {
    expect(resolveVote(["chiron", "werewolf", "centaur", "centaur"], [1, 2, 3, 0])).toMatchObject({ tally: [1, 2, 1, 1], deaths: [1], winningTeam: "centaur" });
  });
  it("with nobody on the Werewolf team, the Centaurs win only by eliminating nobody; otherwise nobody wins", () => {
    expect(resolveVote(["sage", "centaur", "centaur"], [1, 2, 0]).winningTeam).toBe("centaur");
    expect(resolveVote(["sage", "centaur", "centaur"], [1, 0, 1]).winningTeam).toBe("nobody");
  });
  it("with no Werewolf held, the Werewolf team's players count as Werewolves (allies and the bitten)", () => {
    // A Centaur falls: the Werewolf team wins, as it would with a Werewolf held.
    expect(resolveVote(["spooker", "centaur", "centaur"], [1, 0, 1])).toMatchObject({ winningTeam: "werewolf", winners: [0], wolvesDown: 0, centaursDown: 1 });
    // The ally falls: it counts as a Werewolf eliminated.
    const o = resolveVote(["spooker", "centaur", "centaur"], [1, 0, 0]);
    expect(o).toMatchObject({ winningTeam: "centaur", winners: [1, 2], wolvesDown: 1, centaursDown: 0 });
    expect(o.headline).toMatch(/No player held a Werewolf card, so the Werewolf team's players counted as Werewolves/);
    // Nobody falls: no Werewolf was eliminated, so the Werewolf team wins.
    expect(resolveVote(["spooker", "centaur", "centaur"], [1, 2, 0])).toMatchObject({ winningTeam: "werewolf", winners: [0] });
    // Blood Price as usual: one stand-in and one Centaur tied and eliminated is a Werewolf-team win.
    expect(resolveVote(["moonsage", "centaur", "sage", "centaur"], [1, 0, 0, 1])).toMatchObject({ deaths: [0, 1], winningTeam: "werewolf", wolvesDown: 1, centaursDown: 1 });
    expect(resolveVote(["moonsage", "spooker", "sage", "centaur", "centaur"], [1, 0, 0, 1, 2])).toMatchObject({ deaths: [0, 1], winningTeam: "centaur", wolvesDown: 2 });
    // A bitten player is on the Werewolf team, so stands in too (here the only one).
    expect(resolveVote(["sage", "centaur", "centaur"], [1, 0, 0], { bitten: { seat: 0, by: 1 } })).toMatchObject({ winningTeam: "centaur", wolvesDown: 1 });
    // With a Werewolf held, nothing changes: an ally's fall is no Werewolf's.
    expect(resolveVote(["spooker", "werewolf", "centaur"], [1, 0, 0]).winningTeam).toBe("werewolf");
    // The Pyre is not the Werewolf team: a Kindler never stands in, and a burning still denies the wolves.
    expect(resolveVote(["kindler", "spooker", "sage", "centaur"], [1, 0, 0, 0]).winningTeam).toBe("nobody");
    expect(resolveVote(["phoenix", "spooker", "sage", "centaur"], [1, 0, 0, 0])).toMatchObject({ deaths: [0], burned: true, winningTeam: "nobody" });
    expect(resolveVote(["phoenix", "spooker", "sage", "centaur"], [1, 0, 0, 1])).toMatchObject({ deaths: [0, 1], burned: true, winningTeam: "centaur" });
  });
  describe("Blood Price", () => {
    const cards = ["werewolf", "centaur", "sage", "centaur"];
    it("makes a Werewolf and a Centaur tied and eliminated a Werewolf-team win (the case it exists for)", () => {
      const o = resolveVote(cards, [1, 0, 0, 1]);
      expect(o).toMatchObject({ deaths: [0, 1], winningTeam: "werewolf", wolvesDown: 1, centaursDown: 1, winners: [0] });
      expect(o.headline).toMatch(/Blood Price/);
    });
    it("is off under the legacy rule: any Werewolf eliminated wins for the Centaurs", () => {
      expect(resolveVote(cards, [1, 0, 0, 1], { rules: LEGACY_RULES }).winningTeam).toBe("centaur");
    });
    it("lets the Centaurs win when more Werewolves than Centaurs fall", () => {
      expect(resolveVote(["werewolf", "werewolf", "centaur", "sage", "centaur"], [1, 0, 0, 2, 2]).winningTeam).toBe("werewolf");
      expect(resolveVote(["werewolf", "werewolf", "centaur", "sage", "centaur"], [1, 0, 1, 0, 3])).toMatchObject({ deaths: [0, 1], winningTeam: "centaur" });
    });
    it("does not count allies, creatures or the bitten as Centaurs", () => {
      expect(resolveVote(["werewolf", "whisperer", "centaur", "sage"], [1, 0, 0, 1]).winningTeam).toBe("centaur");
      expect(resolveVote(["werewolf", "phoenix", "centaur", "sage"], [1, 0, 0, 1], { rules: { burningDeniesWolves: false } }).winningTeam).toBe("centaur");
      expect(resolveVote(["werewolf", "cuckoo", "centaur", "sage"], [1, 0, 0, 1]).winningTeam).toBe("centaur");
      expect(resolveVote(["werewolf", "sage", "centaur", "centaur"], [1, 0, 0, 1], { bitten: { seat: 1, by: 0 } }).winningTeam).toBe("centaur");
    });
  });

  describe("the Pyre and loners: one ordered list, each pair tested", () => {
    it("a burning wins for every Pyre card's holder, alive or dead", () => {
      const o = resolveVote(["phoenix", "kindler", "werewolf", "centaur", "sage"], [4, 0, 0, 0, 0]);
      expect(o).toMatchObject({ deaths: [0], burned: true });
      expect(o.winners).toEqual([0, 1]);
      expect(o.why[1]).toMatch(/^Won: .*Pyre.*a player holding a Phoenix was eliminated/);
    });
    it("burning v. Werewolf win: denied by default, alongside when the rule is off", () => {
      const cards = ["phoenix", "kindler", "werewolf", "centaur", "sage"], votes = [4, 0, 0, 0, 0];
      expect(resolveVote(cards, votes)).toMatchObject({ winningTeam: "nobody", winners: [0, 1] });
      expect(resolveVote(cards, votes, { rules: { burningDeniesWolves: false } })).toMatchObject({ winningTeam: "werewolf", winners: [0, 1, 2] });
    });
    it("burning v. Centaur win: kept when a Werewolf also fell (Blood Price as usual)", () => {
      const o = resolveVote(["phoenix", "werewolf", "centaur", "sage", "kindler"], [1, 0, 0, 1, 2]);
      expect(o).toMatchObject({ deaths: [0, 1], winningTeam: "centaur", burned: true, wolvesDown: 1, centaursDown: 0 });
      expect(o.winners).toEqual([0, 2, 3, 4]);
      // A Werewolf and a Centaur fell with the Phoenix: Blood Price makes it no Centaur win, and the burning denies the wolves.
      const tie = resolveVote(["phoenix", "werewolf", "centaur", "sage"], [1, 2, 0, 0], { rules: { eliminationVotes: 1 } });
      expect(tie).toMatchObject({ winningTeam: "nobody", burned: true, winners: [0] });
    });
    it("burning v. Stalking Horse: the burning denies the decoy's win", () => {
      expect(resolveVote(["phoenix", "stalkinghorse", "centaur", "werewolf"], [1, 0, 0, 1])).toMatchObject({ deaths: [0, 1], winningTeam: "nobody", winners: [0] });
      expect(resolveVote(["phoenix", "stalkinghorse", "centaur", "werewolf"], [1, 0, 0, 1], { rules: { burningDeniesWolves: false } })).toMatchObject({ winningTeam: "werewolf" });
    });
    it("burning v. no Werewolf held: the Centaurs cannot win (someone fell), the Pyre does", () => {
      expect(resolveVote(["phoenix", "centaur", "sage"], [1, 0, 0])).toMatchObject({ winningTeam: "nobody", winners: [0] });
    });
    it("Pyre cards are not Centaurs under Blood Price", () => {
      expect(resolveVote(["werewolf", "kindler", "centaur", "sage"], [1, 0, 0, 1], { rules: { burningDeniesWolves: false } })).toMatchObject({ deaths: [0, 1], winningTeam: "centaur", centaursDown: 0 });
    });
    it("no Phoenix held: by default a Kindler's elimination counts as the burning; under the other rule the Pyre cannot win", () => {
      expect(resolveVote(["kindler", "werewolf", "centaur"], [1, 0, 0])).toMatchObject({ deaths: [0], burned: true, winners: [0] });
      expect(resolveVote(["kindler", "werewolf", "centaur"], [1, 0, 0], { rules: { pyreFallback: "none" } })).toMatchObject({ burned: false, winningTeam: "werewolf", winners: [1] });
    });
    it("an Heir's card turned Phoenix burns like one (passed as phoenix seats)", () => {
      expect(resolveVote(["heir", "werewolf", "centaur"], [1, 0, 0], { phoenix: [true, false, false] })).toMatchObject({ burned: true, winners: [0] });
    });
    it("the Heavy Hand's vote counts double, whoever it goes to", () => {
      expect(resolveVote(["heavyhand", "phoenix", "werewolf", "centaur"], [1, 2, 1, 2]).tally).toEqual([0, 3, 2, 0]);
      expect(resolveVote(["heavyhand", "phoenix", "werewolf", "centaur"], [2, 2, 1, 1]).tally).toEqual([0, 2, 3, 0]);
    });
    it("a bitten Pyre card's holder plays for the wolves; the card still burns", () => {
      const o = resolveVote(["phoenix", "werewolf", "kindler", "centaur"], [3, 0, 0, 0], { bitten: { seat: 0, by: 1 } });
      expect(o).toMatchObject({ deaths: [0], burned: true, teams: ["werewolf", "werewolf", "pyre", "centaur"], winners: [2] });
    });
    it("loners after everything: the Cuckoo by its egg, then the Oxpecker with its host (even a Pyre host)", () => {
      const o = resolveVote(["cuckoo", "phoenix", "kindler", "oxpecker", "werewolf", "centaur"], [1, 0, 1, 1, 1, 1], { marks: { cuckoo: 1, oxpecker: 2 } });
      expect(o.winners).toEqual([0, 1, 2, 3]);
      expect(resolveVote(["cuckoo", "werewolf", "centaur"], [1, 2, 1], { marks: { cuckoo: 1 } }).winners).toEqual([0, 2]);
      expect(resolveVote(["cuckoo", "werewolf", "centaur"], [2, 0, 0], { marks: { cuckoo: 1 } }).winners).toEqual([1]);
    });
    it("Werewolf and Centaur tied: the Werewolves win (the case Blood Price exists for)", () => {
      expect(resolveVote(["werewolf", "centaur", "sage"], [1, 0, 1]).winningTeam).toBe("werewolf");
    });
    it("names the cards behind the count, and says a wolf ally counts for neither side", () => {
      // A Rustler traded with the Moonsage: the Moonsage's dealt seat now holds the Rustler, a Centaur-team card.
      const tie = resolveVote(["werewolf", "moonsage", "sage", "rustler", "centaur", "sentry"], [1, 0, 0, 1, 3, 3]);
      expect(tie.winningTeam).toBe("werewolf");
      expect(tie.headline).toBe("A Werewolf fell (the Werewolf), but so did a Centaur-team card (the Rustler), 1 to 1. (The Moonsage is on the Werewolf team but not a Werewolf, so it counts for neither side.) The Werewolf team wins under the Blood Price.");
      const ally = resolveVote(["werewolf", "moonsage", "sage", "rustler", "centaur", "sentry"], [1, 0, 0, 1, null, null]);
      expect(ally.winningTeam).toBe("centaur");
      expect(ally.headline).toMatch(/Moonsage is on the Werewolf team but not a Werewolf.*The Centaurs win\.$/);
      expect(resolveVote(["werewolf", "werewolf", "rustler", "sage", "centaur", "sentry"], [1, 0, 0, 1, 2, 2]).headline).toMatch(/2 to 1: 2 Werewolf cards against the Rustler/);
    });
    it("says, per eliminated seat, how its death counted (the 9 Dec playtest's three-way tie)", () => {
      // A Werewolf, the Moonsage and a Rustler tied on 2 votes each: 1 Werewolf to 1 Centaur-team card, the Moonsage counts for neither.
      const cards = ["werewolf", "moonsage", "rustler", "centaur", "sage", "tracker"] as RoleId[];
      const o = resolveVote(cards, [2, 2, 1, 0, 0, 1]);
      expect(o).toMatchObject({ deaths: [0, 1, 2], winningTeam: "werewolf", wolvesDown: 1, centaursDown: 1 });
      expect(o.counted!.map(c => c?.as ?? null)).toEqual(["werewolf", "ally", "centaur", null, null, null]);
      expect(o.counted![1]!.text).toBe("counted for neither side (Werewolf team, not a Werewolf)");
      expect(countLine(o)).toBe("1 Werewolf to 1 Centaur-team card");
      // Only the wolves voted for the Rustler: under "Blood Price counts the condemned" it does not count, and the Centaurs win.
      const ruled = resolveVote(cards, [2, 2, 1, 0, 0, 1], { rules: { bloodPriceCondemned: true } });
      expect(ruled).toMatchObject({ winningTeam: "centaur", centaursDown: 0 });
      expect(ruled.counted![2]).toMatchObject({ as: "uncondemned", team: "centaur" });
      expect(countLine(ruled)).toBe("1 Werewolf to 0 Centaur-team cards");
      // Blood Price off: a Centaur-team death costs nothing.
      const free = resolveVote(cards, [2, 2, 1, 0, 0, 1], { rules: { bloodPrice: false } });
      expect(free.counted![2]!.as).toBe("centaurFree");
      expect(countLine(free, { bloodPrice: false })).toBe("1 Werewolf eliminated");
      // Nobody eliminated; a stand-in; a burning Phoenix.
      const none = resolveVote(cards, [1, 2, 3, 4, 5, 0]);
      expect(none.counted!.every(c => c === null)).toBe(true);
      expect(countLine(none)).toBe("Nobody was eliminated");
      expect(resolveVote(["moonsage", "centaur", "sage"], [1, 0, 0]).counted![0]).toMatchObject({ as: "werewolf", standIn: true });
      const burn = resolveVote(["phoenix", "werewolf", "centaur", "sage"], [1, 0, 0, 0]);
      expect(burn.counted![0]).toMatchObject({ as: "other", team: "pyre", burned: true });
      expect(burn.counted![0]!.text).toMatch(/Phoenix burned, so the Pyre wins/);
    });
    it("Stalking Horse and Werewolf tied: the Werewolf team wins by rule (a)", () => {
      const o = resolveVote(["stalkinghorse", "werewolf", "centaur", "sage"], [1, 0, 0, 1]);
      expect(o).toMatchObject({ deaths: [0, 1], winningTeam: "werewolf", winners: [0, 1] });
      expect(o.headline).toMatch(/Stalking Horse was eliminated.*even though a Werewolf fell too/);
    });
    it("an Oxpecker bonded to a seat later bitten wins with the wolves, unknowingly", () => {
      const o = resolveVote(["oxpecker", "sage", "werewolf", "centaur"], [3, 3, 3, 1], { bitten: { seat: 1, by: 2 }, marks: { oxpecker: 1 } });
      expect(o).toMatchObject({ deaths: [3], winningTeam: "werewolf", winners: [0, 1, 2] });
    });
  });

  it("explains every seat's result in one sentence that starts with Won or Lost", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const r = rng(seed);
      const cards = shuffle(["werewolf", "stalkinghorse", "sage", "centaur", "phoenix", "kindler", "cuckoo", "oxpecker", "heavyhand"], r).slice(0, 7);
      const votes = cards.map((_, i) => { let v = Math.floor(r() * 6); if (v >= i) v++; return v; });
      const o = resolveVote(cards, votes, { marks: { cuckoo: 1, oxpecker: 2 }, bitten: seed % 3 ? null : { seat: 4, by: 0 } });
      o.why.forEach((w, i) => expect(w, `${seed}:${i}`).toMatch(o.winners.includes(i) ? /^Won: .+\.$/ : /^Lost: .+\.$/));
      // Every eliminated seat, and only those, says how it counted, and the per-seat counts add up to the tally.
      expect(o.counted!.flatMap((c, i) => (c ? [i] : [])), `${seed}`).toEqual(o.deaths);
      expect(o.counted!.filter(c => c?.as === "werewolf").length, `${seed}`).toBe(o.wolvesDown);
      expect(o.counted!.filter(c => c?.as === "centaur").length, `${seed}`).toBe(o.centaursDown);
    }
  });
});

describe("commands", () => {
  const lobby = { ...HOME_CONTEXT, phase: "lobby" as const, member: true, host: true, players: 2, deck: recommendedDeck(3, 3) };
  it("hides commands of other phases and explains the ones that cannot run yet", () => {
    expect(availability(COMMAND["game.start"], HOME_CONTEXT)).toMatchObject({ ok: false, hidden: true });
    expect(availability(COMMAND["game.start"], lobby)).toEqual({ ok: false, reason: "Needs 3 players (2 seated).", hidden: false });
    expect(availability(COMMAND["game.start"], { ...lobby, players: 3 })).toEqual({ ok: true });
    expect(availability(COMMAND["game.start"], { ...lobby, players: 3, center: 4 })).toMatchObject({ ok: false });
    expect(availability(COMMAND["game.start"], { ...lobby, players: 3, host: false })).toMatchObject({ ok: false, reason: "Only the host can do this." });
  });
  it("checks the deck against the table's rules before starting", () => {
    const deck = ["werewolf", "moonthief", "sage", "centaur", "centaur", "rustler", "sentry", "farrier"];
    expect(availability(COMMAND["game.start"], { ...lobby, players: 5, deck, rules: { ...DEFAULT_RULES, daySwap: true } })).toMatchObject({ ok: false, reason: expect.stringMatching(/Moon-Thief needs 7/) });
    expect(availability(COMMAND["game.start"], { ...lobby, players: 5, deck, rules: { ...DEFAULT_RULES, daySwap: true, thiefMinPlayers: 5 } })).toEqual({ ok: true });
  });
  it("validates rule values before setting them", () => {
    expect(availability(COMMAND["setup.setRule"], lobby, { rule: "census", value: "three" })).toEqual({ ok: true });
    expect(availability(COMMAND["setup.setRule"], lobby, { rule: "census", value: true })).toMatchObject({ ok: false, reason: expect.stringMatching(/one of/) });
    expect(COMMAND["setup.setRule"].params.safeParse({ rule: "bloodPrice", value: false }).success).toBe(true);
    expect(COMMAND["setup.setRule"].params.safeParse({ rule: "nope", value: false }).success).toBe(false);
  });
  it("says why chat is closed at night rather than hiding it", () => {
    expect(availability(COMMAND["chat.send"], { ...lobby, phase: "night" })).toEqual({ ok: false, reason: "The table is silent at night.", hidden: false });
  });
  it("offers a card's chat and day powers only to the player dealt it", () => {
    const day = { ...lobby, phase: "day" as const, seated: true };
    expect(availability(COMMAND["chat.sendSigned"], day)).toMatchObject({ ok: false, hidden: true });
    expect(availability(COMMAND["chat.sendSigned"], { ...day, chatPower: "signed" })).toEqual({ ok: true });
    expect(COMMAND["chat.sendUnsigned"]).toBeUndefined();
    expect(availability(COMMAND["day.queueSwap"], day)).toMatchObject({ ok: false, hidden: true, reason: expect.stringMatching(/Moon-Thief/) });
    expect(availability(COMMAND["day.queueSwap"], { ...day, dayPower: "swap" })).toEqual({ ok: true });
    expect(availability(COMMAND["day.clearSwap"], { ...day, dayPower: "swap" })).toMatchObject({ ok: false, reason: "You have no swap queued." });
    expect(availability(COMMAND["day.clearSwap"], { ...day, dayPower: "swap", swapQueued: true })).toEqual({ ok: true });
  });
  it("offers the play-test hooks only at a play-test table, and only to the host", () => {
    expect(availability(COMMAND["setup.fixDeal"], lobby)).toMatchObject({ ok: false, hidden: true });
    expect(availability(COMMAND["setup.fixDeal"], { ...lobby, playtest: true })).toEqual({ ok: true });
    expect(availability(COMMAND["setup.fixDeal"], { ...lobby, playtest: true, host: false })).toMatchObject({ ok: false });
    expect(availability(COMMAND["game.abandon"], { ...lobby, phase: "day", playtest: false })).toMatchObject({ ok: false });
    expect(availability(COMMAND["game.abandon"], { ...lobby, phase: "day", playtest: true })).toEqual({ ok: true });
  });
  it("accepts named-role decisions in a night plan", () => {
    const p = COMMAND["night.planStep"].params;
    expect(p.safeParse({ step: "glamour", plan: { branches: [], otherwise: { kind: "pick", targets: [{ k: "p", i: 1 }], role: "sage" } } }).success).toBe(true);
    expect(p.safeParse({ step: "listen", plan: { branches: [], otherwise: { kind: "name", role: "sage" } } }).success).toBe(true);
    expect(p.safeParse({ step: "listen", plan: { branches: [], otherwise: { kind: "name", role: "augur" } } }).success).toBe(false);
  });
  it("declares for every command whether others can perceive it", () => {
    for (const c of COMMANDS) expect(typeof (c as { perceivable?: unknown }).perceivable, c.id).toBe("boolean");
    expect(COMMAND["chat.send"].perceivable).toBe(true);
    expect(COMMAND["night.planStep"].perceivable).toBe(false);
    expect(COMMAND["day.cutLine"].perceivable).toBe(false);
  });
  it("opens the vote only in the vote phase, and says how to get there", () => {
    const day = { ...lobby, phase: "day" as const, seated: true }, vote = { ...day, phase: "vote" as const };
    expect(availability(COMMAND["day.vote"], day)).toMatchObject({ ok: false, hidden: false, reason: expect.stringMatching(/day_ready/) });
    expect(availability(COMMAND["day.vote"], vote)).toEqual({ ok: true });
    expect(availability(COMMAND["day.ready"], day)).toEqual({ ok: true });
    expect(availability(COMMAND["chat.send"], vote)).toMatchObject({ ok: false, reason: expect.stringMatching(/closed during the vote/) });
    expect(availability(COMMAND["chat.send"], { ...vote, rules: { ...DEFAULT_RULES, chatDuringVote: true } })).toEqual({ ok: true });
    expect(availability(COMMAND["day.queueSwap"], { ...vote, dayPower: "swap" })).toEqual({ ok: true });
  });
  it("offers seals and the cut only to the cards that have them", () => {
    const day = { ...lobby, phase: "day" as const, seated: true, deck: ["signet", "notary", "counterfeiter", "hush", "werewolf"] };
    expect(availability(COMMAND["chat.sendReport"], { ...day, chatPower: "report" })).toEqual({ ok: true });
    expect(availability(COMMAND["chat.forgeSeal"], { ...day, chatPower: "forge" }, { as: "notary", seat: 1, seat2: 2, card: "werewolf" })).toEqual({ ok: true });
    expect(availability(COMMAND["chat.forgeSeal"], { ...day, chatPower: "forge" }, { as: "notary", seat: 1, card: "werewolf" })).toMatchObject({ ok: false, reason: expect.stringMatching(/seat2/) });
    expect(availability(COMMAND["chat.forgeSeal"], { ...day, chatPower: "forge" }, { as: "notary", seat: 1, seat2: 1, card: "werewolf" })).toMatchObject({ ok: false, reason: expect.stringMatching(/two different/) });
    expect(availability(COMMAND["chat.forgeSeal"], { ...day, chatPower: "forge", deck: ["werewolf"] }, { as: "signet", text: "x" })).toMatchObject({ ok: false, reason: expect.stringMatching(/no Signet in this deck/) });
    expect(availability(COMMAND["chat.forgeSeal"], { ...day, chatPower: "report" })).toMatchObject({ ok: false, hidden: true });
    expect(availability(COMMAND["day.cutLine"], { ...day, dayPower: "cut" })).toEqual({ ok: true });
    expect(availability(COMMAND["day.cutLine"], { ...day, phase: "vote", dayPower: "cut", rules: { ...DEFAULT_RULES, cutDuringVote: false } })).toMatchObject({ ok: false });
    expect(availability(COMMAND["day.cutLine"], day)).toMatchObject({ ok: false, hidden: true });
    expect(toolDefinitions().find(t => t.name === "chat_forgeSeal")?.inputSchema).toMatchObject({ type: "object" });
    expect(toolDefinitions().some(t => t.name === "presence_heartbeat")).toBe(false);
  });
  it("lists account tools by account permission, and room tools (each needing a grant) only to a connection that can ask for grants", () => {
    const names = (scopes: Parameters<typeof toolDefinitions>[0]) => toolDefinitions(scopes).map(t => t.name).sort();
    // No account permission at all: what needs none.
    expect(names([])).toEqual(["account_view", "rules_read"]);
    expect(names(["rooms:create"])).toEqual(["account_view", "room_create", "rules_read"]);
    expect(names(["presets:read"])).toEqual(["account_view", "preset_export", "preset_list", "rules_read"]);
    expect(names(["presets:write"])).toEqual(["account_view", "preset_delete", "preset_duplicate", "preset_import", "preset_rename", "rules_read"]);
    const all = names(undefined);
    expect(all).toEqual(expect.arrayContaining(["grant_request", "grant_await", "grant_release", "rooms_list", "room_join", "night_planStep", "day_vote", "chat_send", "room_view", "game_start", "setup_setRule", "preset_save", "preset_load"]));
    expect(all.some(n => n.startsWith("connect_") || n.startsWith("ui_") || n.startsWith("media_") || n === "grant_approve" || n === "grant_revoke")).toBe(false);
    // Every room tool takes the grant code; it is required except where the tool also answers for the account.
    const tool = (n: string) => toolDefinitions().find(t => t.name === n)!;
    expect(tool("day_vote").inputSchema).toMatchObject({ type: "object", required: ["seat", "grant"] });
    expect(tool("room_view").inputSchema).toMatchObject({ required: ["grant"] });
    expect(tool("rules_read").inputSchema.required).toBeUndefined();
    expect(tool("day_vote").description).toMatch(/\{ "seat": <seat number/);
    expect(tool("day_vote").description).toMatch(/grant code for the room with the "play" permission/);
    expect(tool("room_wait").inputSchema).toMatchObject({ properties: { until: { enum: ["any", "phase", "chat", "turn"] } } });
    // Without grants:request a room tool is useless, so it is not listed.
    expect(names(["rooms:list", "rooms:create", "rooms:join", "presets:read", "presets:write"])).not.toContain("day_vote");
  });
  it("maps each room command to the one room permission it needs", () => {
    const perm = (n: string) => { const a = mcpAccess(n); return a?.kind === "room" ? a.permission : a?.kind; };
    expect([perm("room_view"), perm("room_wait"), perm("rules_read"), perm("preset_list")]).toEqual(["view", "view", "view", "view"]);
    expect([perm("night_planStep"), perm("day_vote"), perm("day_queueSwap"), perm("room_leave"), perm("room_sitOut")]).toEqual(["play", "play", "play", "play", "play"]);
    expect([perm("chat_send"), perm("chat_sendSigned"), perm("chat_forgeSeal")]).toEqual(["chat", "chat", "chat"]);
    expect([perm("game_start"), perm("setup_fixDeal"), perm("preset_load"), perm("day_endDiscussion")]).toEqual(["host", "host", "host", "host"]);
    expect([perm("room_create"), perm("room_join"), perm("grant_request"), perm("preset_rename")]).toEqual(["account", "account", "tool", "tool"]);
    expect(COMMANDS.filter(c => c.id.startsWith("connect.") || c.id.startsWith("grant.")).every(c => !mcpAccess(c.id.replace(".", "_")) || mcpAccess(c.id.replace(".", "_"))!.kind === "tool")).toBe(true);
  });
});

describe("night noise (rule nightNoise)", () => {
  const fnv = (t: string) => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); };
  /** A generator that counts its draws. */
  const counted = (seed = 1) => { const r = seededRng(seed); const f = Object.assign(() => { f.n++; return r(); }, { n: 0 }); return f; };
  const replayDeck = ["wisp", "fogbank", "eavesdropper", "herald", "forger", "centaur", "rustler", "cuckoo", "sentry", "sage"];
  /** The "scenario replay" night above (every decision forced, a seeded stream per turn), under these rules. */
  const seededNight = (rules: Partial<Rules>, base = 1000) => {
    const s = dealFixed(replayDeck, 6, rules);
    const log: LogEntry[] = [];
    const seats: NightSeat[] = s.dealt.map(() => ({ plan: {}, progress: freshProgress() }));
    nightTurns(replayDeck).forEach((role, turn) => log.push(...runTurn(s, role, seats, turn + 1, seededRng(base + turn), log, { force: true })));
    log.push(...dawn(s, replayDeck, 99, seededRng(77)));
    return { s, log, text: JSON.stringify({ log, shown: s.shown, marks: s.marks, cards: s.cards, center: s.center }) };
  };
  /** A generator that returns these values first (to script a noise trigger and its draw), then a seeded stream. */
  const scripted = (...first: number[]) => { const r = seededRng(1); let i = 0; return () => (i < first.length ? first[i++] : r()); };
  /** The value that makes a uniform draw over `of` cards land on card `k` (deal order: seats, then the centre). */
  const card = (k: number, of = 6) => (k + 0.5) / of;
  const looks = (log: LogEntry[]) => log.flatMap(e => (e.ev.kind === "look" && e.ev.roles ? [{ e, roles: e.ev.roles }] : []));

  it("is a rule: a whole percentage from 0 to 100, default 0, set through setup.setRule", () => {
    expect(DEFAULT_RULES.nightNoise).toBe(0);
    for (const ok of [0, 3, 100]) expect(ruleValueProblem("nightNoise", ok)).toBeNull();
    for (const bad of [-1, 101, 2.5, "3", true, null, NaN]) expect(ruleValueProblem("nightNoise", bad)).toMatch(/whole number from 0 to 100/);
    expect(rulesOf({ nightNoise: 250 }).nightNoise).toBe(0);
    expect(rulesOf({ nightNoise: 12 }).nightNoise).toBe(12);
    const lobby = { ...HOME_CONTEXT, inRoom: true, phase: "lobby" as const, seated: true, host: true };
    expect(availability(COMMAND["setup.setRule"], lobby, { rule: "nightNoise", value: 3 })).toEqual({ ok: true });
    expect(availability(COMMAND["setup.setRule"], lobby, { rule: "nightNoise", value: 101 })).toMatchObject({ ok: false });
    expect(COMMAND["setup.setRule"].description).toMatch(/nightNoise \(0 to 100, default 0\)/);
    expect(toolDefinitions().find(t => t.name === "setup_setRule")!.description).toMatch(/nightNoise/);
    const means = (n: number) => describeRules({ ...DEFAULT_RULES, nightNoise: n }).find(r => r.rule === "nightNoise")!;
    expect(means(0)).toMatchObject({ isDefault: true, means: expect.stringMatching(/^No noise/) });
    expect(means(3)).toMatchObject({ isDefault: false, means: expect.stringMatching(/about 3% of night looks at a card show a random card from the deck/) });
  });

  it("0% is a no-op: nothing is drawn, and a seeded night is byte-for-byte what it was before the rule existed", () => {
    const s = state(["sage", "werewolf", "centaur"], ["herald", "forger", "sentry"]);
    const r = counted();
    expect(inform(s, r, { kind: "card", truth: "werewolf", shown: "werewolf" })).toEqual({ kind: "card", truth: "werewolf", shown: "werewolf" });
    expect(r.n).toBe(0);
    // The hash of this exact night with no noise rule at all (re-recorded when the wolf allies' action was added).
    expect(fnv(seededNight({}).text)).toBe("63d1139a");
    expect(fnv(seededNight({ nightNoise: 0 }).text)).toBe("63d1139a");
    // A game stored before the rule existed has no value at all.
    const old = state(["sage", "werewolf", "centaur"], ["herald", "forger", "sentry"]);
    delete (old.rules as Partial<Rules>).nightNoise;
    expect(act(old, 0, { read: always(P(1)) })[0].ev).toMatchObject({ roles: ["werewolf"] });
  });

  it("at 100% every look reports a card drawn from the deck (which may be the true one); no card moves; the viewer's entry carries no sign", () => {
    let changed = 0, same = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { s, log } = seededNight({ nightNoise: 100 }, seed * 100);
      const quiet = seededNight({}, seed * 100);
      for (const { e, roles } of looks(log)) {
        roles.forEach((told, i) => {
          expect(replayDeck).toContain(told);
          const was = e.hidden?.noise?.[i] ?? null;
          // A look is marked only when the draw changed what was told; then the truth is kept beside it.
          if (was !== null) { changed++; expect(told).not.toBe(was); expect(e.hidden!.truth).toHaveLength(roles.length); } else same++;
        });
        // What the player gets during the game is the entry without `hidden`: the same shape as an honest look.
        const { hidden: _h, ...journal } = e;
        expect(Object.keys(journal.ev).sort()).toEqual(["kind", "roles", "slots"]);
      }
      // Noise moves no card. (Plans branch on what was told, so compare a night with nothing conditional: all forced.)
      expect([...s.cards, ...s.center].sort()).toEqual([...quiet.s.cards, ...quiet.s.center].sort());
      expect(s.instRole).toEqual(quiet.s.instRole);
    }
    expect(changed).toBeGreaterThan(same); // ten distinct cards: most draws differ, some match
    expect(same).toBeGreaterThan(0);
    // By hand. The Sage reads a Werewolf; noise triggers and draws the third card dealt, a Centaur.
    const s = state(["sage", "werewolf", "centaur"], ["herald", "forger", "sentry"], { nightNoise: 100 });
    const [e] = advance(s, 0, { read: always(P(1)) }, freshProgress(), 1, scripted(0, card(2)));
    expect(e.ev).toEqual({ kind: "look", slots: [P(1)], roles: ["centaur"] });
    expect(e.hidden).toEqual({ truth: ["werewolf"], noise: ["werewolf"] });
    expect(cardAt(s, P(1))).toBe("werewolf");
    // The draw is not kept away from the true card: here it lands on the Werewolf itself, and nothing is marked.
    const t = state(["sage", "werewolf", "centaur"], ["herald", "forger", "sentry"], { nightNoise: 100 }), r = { n: 0 }, script = scripted(0, card(1));
    const [same1] = advance(t, 0, { read: always(P(1)) }, freshProgress(), 1, () => { r.n++; return script(); });
    expect(same1.ev).toEqual({ kind: "look", slots: [P(1)], roles: ["werewolf"] });
    expect(same1.hidden).toBeUndefined();
    expect(r.n).toBe(2); // the trigger and the card were still drawn
  });

  it("the draw is uniform over every CARD of the deck in play: copies weigh more, and the true card is not excluded", () => {
    const s = state(["sage", "werewolf", "centaur", "centaur"], ["centaur", "herald", "herald"], { nightNoise: 100 });
    const r = seededRng(5), seen: Record<string, number> = {}, N = 42000; let marked = 0;
    for (let i = 0; i < N; i++) {
      const t = inform<Extract<NightInfo, { kind: "card" }>>(s, r, { kind: "card", truth: "werewolf", shown: "werewolf" });
      seen[t.shown] = (seen[t.shown] ?? 0) + 1;
      if (t.unnoised !== undefined) marked++;
      expect(t.unnoised !== undefined).toBe(t.shown !== "werewolf");
    }
    const share = { centaur: 3 / 7, herald: 2 / 7, sage: 1 / 7, werewolf: 1 / 7 };
    expect(Object.keys(seen).sort()).toEqual(Object.keys(share).sort());
    for (const [k, p] of Object.entries(share)) expect(Math.abs(seen[k] / N - p)).toBeLessThan(0.01);
    expect(Math.abs(marked / N - 6 / 7)).toBeLessThan(0.01); // wrong a little less often than the setting
  });

  it("each view is its own draw; noise triggers at the stated rate and changes the look slightly less often", () => {
    const s = state(["sage", "werewolf", "centaur"], ["herald", "forger", "sentry"], { nightNoise: 30 });
    const r = counted(9); let wrong = 0; const N = 40000;
    for (let i = 0; i < N; i++) if (inform(s, r, { kind: "card", truth: "werewolf", shown: "werewolf" }).shown !== "werewolf") wrong++;
    expect(Math.abs((r.n - N) / N - 0.3)).toBeLessThan(0.01); // one extra draw per trigger
    expect(Math.abs(wrong / N - 0.3 * 5 / 6)).toBeLessThan(0.01); // six cards, one of them the Werewolf
    // The Notary reads two cards: over many nights each of the four (noisy, clean) combinations turns up.
    const combos = new Set<string>();
    for (let seed = 1; seed <= 200; seed++) {
      const n = state(["notary", "werewolf", "centaur", "sage"], ["herald", "forger", "sentry"], { nightNoise: 50 });
      const [e] = advance(n, 0, { read: always(P(1), P(2)) }, freshProgress(), 1, seededRng(seed));
      combos.add((e.hidden?.noise ?? [null, null]).map(x => (x === null ? "clean" : "noisy")).join("+"));
    }
    expect([...combos].sort()).toEqual(["clean+clean", "clean+noisy", "noisy+clean", "noisy+noisy"]);
  });

  it("is deterministic under a fixed seed, and a different seed gives a different night", () => {
    const a = seededNight({ nightNoise: 40 }, 6000), b = seededNight({ nightNoise: 40 }, 6000);
    expect(a.text).toBe(b.text);
    expect(a.log.some(e => e.hidden?.noise)).toBe(true);
    expect(new Set([1, 2, 3, 4, 5, 6].map(k => seededNight({ nightNoise: 40 }, k * 1000).text)).size).toBeGreaterThan(1);
    expect(a.text).not.toBe(seededNight({}, 6000).text);
  });

  it("the journal says what the player was told; the result log tells the truth and marks the noisy look", () => {
    const s = state(["sage", "werewolf", "centaur"], ["herald", "forger", "sentry"], { nightNoise: 100 });
    const [e] = advance(s, 0, { read: always(P(1)) }, freshProgress(), 1, scripted(0, card(5)));
    const { hidden: _h, ...journal } = e; // convex/rooms.ts `redact`: what the player's own view holds until the end
    expect(say(journal, names, 0)).toBe("You looked at Bo (seat 1)'s card: Sentry.");
    expect(JSON.stringify(journal)).not.toMatch(/werewolf|noise|truth/);
    expect(revealHidden(journal, names)).toBe("");
    const after = say(e, names, -1) + revealHidden(e, names);
    expect(after).toContain("Ada (seat 0) looked at Bo (seat 1)'s card: Sentry.");
    expect(after).toContain("NIGHT NOISE: told Sentry, was Werewolf");
    // An honest look at the same table is not marked.
    const quiet = state(["sage", "werewolf", "centaur"], ["herald", "forger", "sentry"]);
    const [q] = act(quiet, 0, { read: always(P(1)) });
    expect(q.hidden).toBeUndefined();
    expect(noiseNote({ kind: "look", slots: [P(1), P(2)], roles: ["sage", "herald"] }, ["werewolf", "herald"], ["werewolf", null])).toBe("NIGHT NOISE: told Sage, was Werewolf");
  });

  it("a team-only look reports the drawn card's team, on every team; a look is marked only if what was told changed", () => {
    // A lone Werewolf scents the Sage. Noise draws the Werewolf's own card: it is told "Werewolf team", and the log keeps the truth.
    const deal = () => state(["werewolf", "sage", "centaur"], ["herald", "forger", "sentry"], { nightNoise: 100 });
    const scent = advance(deal(), 0, { scent: always(P(1)) }, freshProgress(), 1, scripted(0, card(0))).find(e => e.ev.kind === "look")!;
    expect(scent.ev).toMatchObject({ teams: ["werewolf"] });
    expect(scent.hidden).toEqual({ truth: ["sage"], noise: ["sage"] });
    expect(revealHidden(scent, names)).toMatch(/NIGHT NOISE: told "on the Werewolf team" \(the team of a random card\), was Sage/);
    // Noise draws the Centaur instead: a different card of the same team, so what was told is unchanged and nothing is marked.
    const same = advance(deal(), 0, { scent: always(P(1)) }, freshProgress(), 1, scripted(0, card(2))).find(e => e.ev.kind === "look")!;
    expect(same.ev).toMatchObject({ teams: ["centaur"] });
    expect(same.hidden).toBeUndefined();
    // No special handling of a glamoured card. Without noise the Sage would see the glamour (Herald).
    const glam = () => { const g = state(["glamour", "sage", "centaur"], ["herald", "forger", "sentry"], { nightNoise: 100 }); g.tokens.p2 = { distort: "herald" }; return g; };
    // The draw lands on the true card: the Sage is told the truth, and the log says noise did it.
    const [truthful] = advance(glam(), 1, { read: always(P(2)) }, freshProgress(), 1, scripted(0, card(2)));
    expect(truthful.ev).toMatchObject({ roles: ["centaur"] });
    expect(truthful.hidden).toEqual({ truth: ["centaur"], noise: ["herald"] });
    expect(revealHidden(truthful, names)).toMatch(/NIGHT NOISE: told Foal, was Foal \(without the noise it would have shown Herald\)/);
    // The draw lands on the Herald, which the glamour showed anyway: an ordinary distorted look, not marked as noise.
    const [asGlamour] = advance(glam(), 1, { read: always(P(2)) }, freshProgress(), 1, scripted(0, card(3)));
    expect(asGlamour.ev).toMatchObject({ roles: ["herald"] });
    expect(asGlamour.hidden).toEqual({ truth: ["centaur"] });
  });

  it("a copier's look at the card it copies is spared: told the truth at 100%, nothing drawn, nothing to reveal", () => {
    // Every role with an adopt step, from the role data (today: Gleaner from the centre, Echo from a player).
    const copiers = ROLES.filter(r => r.steps?.some(st => st.effects.some(e => e.kind === "adopt")));
    expect(copiers.map(r => r.id).sort()).toEqual(["echo", "gleaner"]);
    for (const c of copiers) {
      const step = c.steps!.find(st => st.effects.some(e => e.kind === "adopt"))!;
      const target = step.pick!.pools.includes("center") ? C(0) : P(1);
      for (let seed = 1; seed <= 25; seed++) {
        const s = state([c.id, "werewolf", "centaur"], ["sage", "herald", "sentry"], { nightNoise: 100 });
        const truth = cardAt(s, target), r = counted(seed);
        const log = advance(s, 0, { [step.id]: always(target) }, freshProgress(), 1, r);
        expect(log.map(e => e.ev)).toEqual([{ kind: "look", slots: [target], roles: [truth] }, { kind: "adopt", role: truth }]);
        expect(log[0].hidden).toBeUndefined();
        expect(r.n).toBe(0); // the spared look draws nothing from the game's stream
        expect(s.adopted).toEqual({ 0: truth });
      }
    }
    // The gate itself: a spared view comes back untouched without a draw; the same view unspared is noisy.
    const s = state(["gleaner", "werewolf", "centaur"], ["sage", "herald", "sentry"], { nightNoise: 100 }), r = counted();
    expect(inform(s, r, { kind: "card", truth: "sage", shown: "sage", spared: true })).toEqual({ kind: "card", truth: "sage", shown: "sage", spared: true });
    expect(r.n).toBe(0);
    inform(s, r, { kind: "card", truth: "sage", shown: "sage" });
    expect(r.n).toBe(2); // the same view unspared draws a trigger and a card
  });

  it("the exemption is the copied card only: the copy's own later looks, a distortion on the copied card, and a ghost result are as before", () => {
    // A Gleaner that became a Sage reads a player in the Sage's turn: that look is an ordinary card view, so noise can change it.
    let laterNoisy = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = state(["gleaner", "werewolf", "centaur"], ["sage", "herald", "sentry"], { nightNoise: 100 });
      const log = night(s, { 0: { glean: always(C(0)) } }, seed, { 0: { sage: { read: always(P(1)) } } });
      const mine = log.filter(e => e.seat === 0 && e.ev.kind === "look");
      expect(mine[0]).toMatchObject({ role: "gleaner", ev: { roles: ["sage"] } });
      expect(mine[0].hidden).toBeUndefined();
      expect(mine[1].role).toBe("sage");
      if (mine[1].hidden?.noise) { laterNoisy++; expect(mine[1].hidden).toEqual({ truth: ["werewolf"], noise: ["werewolf"] }); }
    }
    expect(laterNoisy).toBeGreaterThan(10);
    // Distortion is not noise: a glamoured card still shows its glamour to the copier (and the copy is still the true card).
    const g = state(["echo", "centaur", "glamour"], ["sage", "herald", "sentry"], { nightNoise: 100 });
    g.tokens.p1 = { distort: "herald" };
    const r = counted();
    const echo = advance(g, 0, { echo: always(P(1)) }, freshProgress(), 1, r);
    expect(echo[0]).toMatchObject({ ev: { roles: ["herald"] }, hidden: { truth: ["centaur"] } });
    expect(echo[0].hidden!.noise).toBeUndefined();
    expect(echo[1].ev).toEqual({ kind: "adopt", role: "centaur" });
    expect(r.n).toBe(0);
    // A ghost result copies nothing (the Eavesdropper only looks), so its look at "the card a Gleaner would take" can be noisy.
    let ghostNoisy = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const e = state(["eavesdropper", "centaur", "centaur"], ["sage", "herald", "gleaner"], { nightNoise: 100 });
      const ghost = night(e, { 0: { listen: decide({ kind: "name", role: "gleaner" }) } }, seed).find(x => x.ev.kind === "overhear")!;
      expect(ghost.hidden).toMatchObject({ source: "ghost" });
      if (ghost.hidden!.copied?.[0]?.noise) ghostNoisy++;
    }
    expect(ghostNoisy).toBeGreaterThan(5);
  });

  it("which effects act on the true card is role data; only a copy spares its look, and a Biter's look stays noisy", () => {
    const kinds = new Map<string, boolean>();
    for (const r of ROLES) for (const st of r.steps ?? []) for (const e of st.effects) { const a = actsOnCard(e); if (a) kinds.set(e.kind, a.sparesNoise); }
    expect([...kinds].sort()).toEqual([["adopt", true], ["bite", false]]);
    // The Biter sniffs a Werewolf; noise shows it the Centaur. The bite operates on the real card and does not take.
    const s = state(["biter", "werewolf", "centaur"], ["sage", "herald", "sentry"], { nightNoise: 100 });
    const log = advance(s, 0, { sniff: always(P(1)), bite: decide({ kind: "do" }) }, freshProgress(), 1, scripted(0, card(2)));
    const sniff = log.find(e => e.step === "sniff")!;
    expect(sniff.ev).toMatchObject({ roles: ["centaur"] });
    expect(sniff.hidden).toEqual({ truth: ["werewolf"], noise: ["werewolf"] });
    expect(log.find(e => e.ev.kind === "bite")!.ev).toEqual({ kind: "bite", seat: 1, took: false });
    // A look at a card just taken is noisy too: the Cutpurse steals a Werewolf and is told it now holds a Sentry.
    const c = state(["cutpurse", "werewolf", "centaur"], ["sage", "herald", "sentry"], { nightNoise: 100 });
    const stolen = advance(c, 0, { steal: always(P(1)) }, freshProgress(), 1, scripted(0, card(5)));
    expect(stolen.find(e => e.ev.kind === "look")).toMatchObject({ ev: { slots: [P(0)], roles: ["sentry"] }, hidden: { truth: ["werewolf"], noise: ["werewolf"] } });
    expect(cardAt(c, P(0))).toBe("werewolf");
  });

  it("what the game DOES follows the true card, and a plan branches on what was told", () => {
    // The Rustler trades only if it "sees" a Sage. It peeks at a Werewolf and is told otherwise: the plan follows the telling.
    for (let seed = 1; seed <= 30; seed++) {
      const r = state(["rustler", "werewolf", "centaur"], ["sage", "herald", "sentry"], { nightNoise: 100 });
      const plan: Plan = { peek: always(P(1)), trade: { branches: [{ roles: ["sage"], decision: { kind: "do" } }], otherwise: { kind: "skip" } } };
      const out = advance(r, 0, plan, freshProgress(), 1, seededRng(seed));
      const told = (out[0].ev as { roles: string[] }).roles[0];
      expect(out[1].ev.kind).toBe(told === "sage" ? "swap" : "skip");
      expect(out[1].cond).toEqual({ saw: [told], branch: told === "sage" ? ["sage"] : null });
    }
  });

  it("information that is not a card view passes the gate unchanged, even at 100%", () => {
    const deck = { dealt: ["werewolf", "eavesdropper", "herder", "sentry", "whisperer", "herald"], centre: ["werewolf", "forger", "centaur", "sage"] };
    const plans = { 5: { proclaim: always(C(1), C(2)) }, 1: { listen: decide({ kind: "name", role: "herder" }) } };
    const run = (rules: Partial<Rules>) => night(state(deck.dealt, deck.centre, rules), plans, 3);
    const only = (log: LogEntry[]) => log.filter(e => ["seats", "moved", "count", "census", "witness", "bitten", "heir", "adopt"].includes(e.ev.kind)).map(e => [e.seat, e.ev]);
    const noisy = run({ nightNoise: 100 }), clean = run({});
    expect(only(noisy)).toEqual(only(clean));
    expect(noisy.find(e => e.ev.kind === "count")!.ev).toMatchObject({ n: 1 });
    expect(noisy.find(e => e.ev.kind === "overhear")!.ev).toMatchObject({ copied: [{ ev: { kind: "count", n: 1 } }] });
    // Every kind goes through `inform` and comes back as it went in.
    const s = state(deck.dealt, deck.centre, { nightNoise: 100 }), r = counted();
    for (const e of noisy) if (["seats", "moved", "count", "census", "witness", "overhear", "announce", "adopt", "bitten", "heir"].includes(e.ev.kind)) expect(inform(s, r, { kind: "event", ev: e.ev as never }).ev).toBe(e.ev);
    expect(r.n).toBe(0);
  });

  it("an Eavesdropper's copy keeps the truth behind a noisy look for the result log, real or ghost", () => {
    // Real: the Sage's noisy look is copied as the Sage was told it.
    const s = state(["eavesdropper", "sage", "centaur"], ["herald", "forger", "sentry"], { nightNoise: 100 });
    const log = night(s, { 1: { read: always(P(2)) }, 0: { listen: decide({ kind: "name", role: "sage" }) } });
    const sage = log.find(e => e.seat === 1 && e.ev.kind === "look")!, heard = log.find(e => e.ev.kind === "overhear")!;
    expect((heard.ev as { copied: { ev: unknown }[] }).copied[0].ev).toEqual(sage.ev);
    expect(heard.hidden).toEqual({ source: 1, copied: [{ truth: ["centaur"], noise: ["centaur"] }] });
    expect(revealHidden(heard, names)).toMatch(/in the copy, NIGHT NOISE: told .*, was Foal; copied from Bo \(seat 1\)/);
    // Ghost: nobody holds the Sage, so the Eavesdropper's own look is drawn, with noise, and marked.
    const g = state(["eavesdropper", "centaur", "centaur"], ["sage", "forger", "sentry"], { nightNoise: 100 });
    const ghost = night(g, { 0: { listen: decide({ kind: "name", role: "sage" }) } }).find(e => e.ev.kind === "overhear")!;
    expect(ghost.hidden).toMatchObject({ source: "ghost", copied: [{ truth: ["centaur"], noise: ["centaur"] }] });
  });
});

describe("the 9 Dec characters (docs/research/roster-candidates.md): Apprentice Sage, Bellwether, Whelp, Outrider, Turncoat", () => {
  it("the Apprentice Sage reads a card only if no player was dealt a Sage (or a card passing for one)", () => {
    const away = state(["apprentice", "werewolf", "centaur", "rustler"], ["sage", "centaur", "sentry"]);
    const log = act(away, 0, { read: always(P(1)) });
    expect(log.map(e => e.ev)).toEqual([{ kind: "dealt", role: "sage", dealt: false }, { kind: "look", slots: [P(1)], roles: ["werewolf"] }]);
    const home = state(["apprentice", "werewolf", "sage", "rustler"], ["centaur", "centaur", "sentry"]);
    const l2 = act(home, 0, { read: always(P(1)) });
    expect(l2.map(e => e.ev.kind)).toEqual(["dealt", "void"]);
    expect(l2[0].ev).toEqual({ kind: "dealt", role: "sage", dealt: true });
    expect(say(l2[1], names, 0)).toMatch(/another player was dealt a Sage/);
    // A Moonsage or Hollow Sage passes for the Sage here too; a Dun Centaur does not.
    for (const twin of ["moonsage", "hollowsage"]) expect(act(state(["apprentice", twin, "centaur", "rustler"], ["sage", "centaur", "sentry"]), 0, { read: always(P(2)) }).map(e => e.ev.kind), twin).toEqual(["dealt", "void"]);
    // It wakes right after the Sage's turn, before any move.
    expect(nightTurns(["sage", "apprentice", "rustler", "werewolf"])).toEqual(["pack", "scent", "read", "apprentice", "rustle"]);
  });
  it("the Bellwether's vote breaks a tie for the most votes, before the Blood Price; the power is the card's", () => {
    // Werewolf (0) and Sage (1) tied 2-2: with the Bellwether's holder (2) on the Werewolf, only the Werewolf falls.
    const cards = ["werewolf", "sage", "bellwether", "centaur", "spooker"];
    expect(resolveVote(cards, [1, 0, 4, 1, 0])).toMatchObject({ deaths: [0, 1], winningTeam: "werewolf" }); // no tie-break: holder voted off the tie
    const o = resolveVote(cards, [1, 0, 0, 1, 2]);
    expect(o).toMatchObject({ deaths: [0], winningTeam: "centaur" });
    expect(o.notes.join(" ")).toMatch(/Bellwether's holder voted for seat 0/);
    // Whoever holds it has it: the wolf holding it after a move breaks the tie their way.
    expect(resolveVote(["bellwether", "sage", "werewolf", "centaur"], [1, 2, 1, 2])).toMatchObject({ deaths: [1], winningTeam: "werewolf" });
    // No tie, no effect; a protection still saves the seat it picked.
    expect(resolveVote(cards, [0, 0, 0, 1, 0]).deaths).toEqual([0]);
    expect(resolveVote(["bellwether", "sage", "stalwart", "centaur"], [2, 2, 1, 1]).deaths).toEqual([]);
  });
  it("the Whelp's card becomes a Werewolf at dawn if no player holds one, and its holder is told with the census", () => {
    const s = state(["whelp", "sage", "centaur"], ["werewolf", "werewolf", "sentry"]);
    const notes = dawn(s, [], 9, rng());
    expect(notes).toEqual([{ turn: 9, seat: 0, role: "whelp", step: "dawn", via: "auto", ev: { kind: "heir", role: "werewolf", census: ["sentry", "werewolf", "werewolf"] } }]);
    expect(heldRoles(s)).toEqual(["werewolf", "sage", "centaur"]);
    expect(say(notes[0], names, 0)).toMatch(/has become a Werewolf.*census/);
    // It is a Werewolf for the count: eliminating it wins for the Centaurs.
    expect(resolveVote(heldRoles(s), [1, 0, 0]).winningTeam).toBe("centaur");
    // A wolf held: the Whelp stays a Whelp (a wolf ally, not a Werewolf).
    const held = state(["whelp", "werewolf", "centaur"], ["sage", "centaur", "sentry"]);
    expect(dawn(held, [], 9, rng())).toEqual([]);
    expect(heldRoles(held)[0]).toBe("whelp");
    // The turned card travels: a day swap carries the Werewolf it became.
    daySwap(s, 0, 2);
    expect(heldRoles(s)).toEqual(["centaur", "sage", "werewolf"]);
  });
  it("the Outrider counts its neighbours on the Werewolf team when it wakes, after the bite, and sees through disguises", () => {
    const s = state(["outrider", "spooker", "centaur", "werewolf"], ["sage", "centaur", "sentry"]);
    expect(act(s, 0).map(e => e.ev)).toEqual([{ kind: "count", label: "Neighbours on the Werewolf team", n: 2 }]); // a wolf ally and a Werewolf
    const t = state(["centaur", "outrider", "sage", "rustler"], ["werewolf", "centaur", "sentry"]);
    expect(act(t, 1).map(e => e.ev)).toEqual([{ kind: "count", label: "Neighbours on the Werewolf team", n: 0 }]);
    t.bitten.push({ seat: 2, by: 3 });
    expect(act(t, 1).map(e => e.ev)).toEqual([{ kind: "count", label: "Neighbours on the Werewolf team", n: 1 }]);
    // The Stray Outrider gets the same true count in the same turn, and passes for an Outrider.
    const u = state(["strayoutrider", "werewolf", "sage", "centaur"], ["outrider", "centaur", "sentry"]);
    expect(act(u, 0).slice(1).map(e => e.ev)).toEqual([{ kind: "count", label: "Neighbours on the Werewolf team", n: 1 }]);
    expect(act(u, 2, { read: always(P(0)) })[0].ev).toMatchObject({ roles: ["outrider"] });
    // Last in the night: after every move and the bite (an overheard copy waits for it).
    expect(nightTurns(["outrider", "biter", "latecomer", "sentry", "eavesdropper", "centaur"])).toEqual(["pack", "glance", "lateswap", "watch", "bite", "flank", "listen"]);
  });
  it("the Turncoat looks at up to two cards and becomes a passive copy of the first not on the Centaur team", () => {
    // First look shows a Centaur-team card: it may look again; the second shows a Werewolf: it becomes one, passively.
    const s = state(["turncoat", "sage", "werewolf", "centaur"], ["centaur", "rustler", "sentry"]);
    const log = act(s, 0, { look1: always(P(1)), look2: always(P(2)) });
    expect(log.map(e => e.ev)).toEqual([{ kind: "look", slots: [P(1)], roles: ["sage"] }, { kind: "look", slots: [P(2)], roles: ["werewolf"] }, { kind: "adopt", role: "werewolf", passive: true }]);
    expect(heldRoles(s)[0]).toBe("werewolf");
    expect(actingRole(s, 0)).toBe("turncoat"); // no actions or powers of the copy
    expect(resolveVote(heldRoles(s), [1, 0, 0, 0]).winningTeam).toBe("centaur"); // eliminating it is a Werewolf eliminated
    // Seeing a foe first: no second look.
    const t = state(["turncoat", "spooker", "sage", "centaur"], ["werewolf", "rustler", "sentry"]);
    const l2 = act(t, 0, { look1: always(P(1)), look2: always(P(2)) });
    expect(l2.map(e => e.ev.kind)).toEqual(["look", "adopt", "void"]);
    expect(heldRoles(t)[0]).toBe("spooker");
    // A disguise fools it: it copies what it is shown.
    const u = state(["turncoat", "lure", "centaur", "werewolf"], ["sage", "rustler", "phoenix"]);
    u.tokens.p2 = { distort: "werewolf" };
    act(u, 0, { look1: always(P(2)) });
    expect(heldRoles(u)[0]).toBe("werewolf");
    // Two Centaur-team looks: it stays a Turncoat, on the Centaur team.
    const v = state(["turncoat", "sage", "centaur", "werewolf"], ["centaur", "rustler", "sentry"]);
    act(v, 0, { look1: always(P(1)), look2: always(P(2)) });
    expect(heldRoles(v)[0]).toBe("turncoat");
  });
  it("a passive copy wakes with a group still to come, but performs none of the copy's own actions", () => {
    // A custom order puts the pack after the Turncoat's turn: the passive Werewolf wakes with it, but does not scent.
    const s = state(["turncoat", "werewolf", "sage", "centaur"], ["centaur", "rustler", "sentry"]);
    s.order = ["turn", "read", "pack", "scent"];
    const seats: NightSeat[] = s.dealt.map((_, i) => ({ plan: (i === 0 ? { look1: always(P(1)) } : {}) as Plan, progress: freshProgress(), adoptPlans: {} }));
    const log: LogEntry[] = [];
    s.order.forEach((e, k) => log.push(...runTurn(s, e, seats, k + 1, rng(), log, { force: true })));
    const mine = log.filter(e => e.seat === 0);
    expect(mine.map(e => e.ev.kind)).toEqual(["look", "adopt", "seats", "census"]);
    expect(mine.some(e => e.step === "scent")).toBe(false);
  });
});
