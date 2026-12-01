import { describe, expect, it } from "vitest";
import { availability, COMMAND, HOME_CONTEXT, type CommandContext } from "./commands";
import { actorsOf, advance, dawn, dealFixed, freshProgress, nightTurns, orderOf, runTurn, seededRng, shuffle, type LogEntry, type NightSeat, type Plan, type StepPlan } from "./engine";
import { scenarioFingerprint } from "./fingerprint";
import { actionTraits, NIGHT_ACTION, NIGHT_ACTIONS, NIGHT_PHASES, TURN_ACTIONS } from "./nightActions";
import { charactersOf, defaultOrder, describeOrder, isDefaultOrder, moveInOrder, nightOrderProblem, nightSchedule, ORDER_RULES, orderIssues, performersOf, ridersIn, stepTurns, turnKey, turnsOf } from "./nightOrder";
import { ROLE, ROLES, type RoleDef, type Slot } from "./roles";
import type { Rules } from "./settings";

const P = (i: number): Slot => ({ k: "p", i });
const always = (...targets: Slot[]): StepPlan => ({ branches: [], otherwise: { kind: "pick", targets } });
const fnv = (t: string) => { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0"); };
const ALL = ROLES.map(r => r.id);

/**
 * The night as it was before night actions existed, recorded from that code: each night role's wake number and the ids
 * of its steps. The numbers are gone from the role data; they live on here only to prove the derived order equals them.
 */
const LEGACY: Record<string, [number, ...string[]]> = {
  werewolf: [10, "pack", "scent"], stalkinghorse: [11, "pack", "scent"], glamour: [12, "pack", "glamour"], moonthief: [13, "pack"], tracker: [15, "pack", "track"], whisperer: [20, "whisper"],
  forger: [42, "witness", "forge"], spooker: [55, "stampede"], eavesdropper: [93, "pack", "listen"], biter: [96, "pack", "sniff", "bite"], wisp: [14, "wisp"], mistweaver: [16, "veil"], fogbank: [17, "fog"],
  poacher: [44, "poach"], sage: [30, "read"], centaur: [35, "glance"], herald: [40, "proclaim"], notary: [32, "read"], rustler: [45, "peek", "trade"], farrier: [50, "peek", "shoe"], cutpurse: [46, "steal"],
  pickpocket: [47, "lift"], drifter: [48, "drift"], herder: [80, "tally"], latecomer: [88, "swap"], sentry: [90, "watch"], phoenix: [5, "kin"], kindler: [5, "gather"], lure: [5, "gather", "lure"],
  falsewitness: [5, "gather"], embercarrier: [5, "gather", "carry"], heavyhand: [5, "gather"], heir: [5, "gather"], cuckoo: [25, "peek", "egg"], oxpecker: [85, "bond"], gleaner: [2, "glean"], echo: [3, "echo"],
  moonsage: [30, "read"], duncentaur: [35, "glance"], paleherald: [40, "proclaim"], duskrustler: [45, "peek", "trade"], hollowsage: [30, "read"], strayherder: [80, "tally"], mirage: [18, "pack", "mirage"],
  greyherder: [80, "pack", "tally"], drover: [55, "stampede"],
};
/** The turns a deck had under the wake numbers: one per distinct number, in ascending order, named by today's action. */
const legacyOrder = (deck: string[]) => [...new Set(deck.filter(r => LEGACY[r]).sort((a, b) => LEGACY[a][0] - LEGACY[b][0]).map(r => turnKey(r)!))];
const randomDeck = (seed: number) => { const r = seededRng(seed); return shuffle(ROLES.flatMap(x => [x.id, x.id]), r).slice(0, 6 + Math.floor(r() * 12)); };

describe("night actions are entities of their own", () => {
  it("every action has an id, a name, a public description, a phase and a script; ids are unique", () => {
    expect(new Set(NIGHT_ACTIONS.map(a => a.id)).size).toBe(NIGHT_ACTIONS.length);
    for (const a of NIGHT_ACTIONS) {
      expect(a.name.length, a.id).toBeGreaterThan(2);
      expect(a.description, a.id).toMatch(/\.$/);
      expect(NIGHT_PHASES.some(p => p.id === a.phase), a.id).toBe(true);
      for (const l of [...(a.after ?? []), ...(a.before ?? [])]) { expect(NIGHT_ACTION[l.action], `${a.id} → ${l.action}`).toBeDefined(); expect(l.why.length).toBeGreaterThan(20); }
      if (typeof a.rides === "string") expect(NIGHT_ACTION[a.rides]?.rides, a.id).toBeUndefined();
    }
    // The public texts never name who performs an action at a table: they name no seat and no player.
    for (const a of NIGHT_ACTIONS) expect(`${a.name} ${a.description}`).not.toMatch(/seat \d|\byou\b/i);
  });
  it("characters reference actions: none, one or several, and several characters may share one", () => {
    expect(ROLE.chiron.night).toBeUndefined();
    expect(ROLE.sage.night).toEqual(["read"]);
    expect(ROLE.biter.night).toEqual(["pack", "bite"]);
    expect(charactersOf("read")).toEqual(["sage", "moonsage", "hollowsage"]);
    expect(charactersOf("pack")).toEqual(ROLES.filter(r => r.tags.includes("pack")).map(r => r.id));
    for (const r of ROLES) for (const a of r.night ?? []) expect(NIGHT_ACTION[a], `${r.id} → ${a}`).toBeDefined();
    // Every action is performed by some character, and every character with a night ends up in a turn.
    for (const a of NIGHT_ACTIONS) expect(charactersOf(a.id).length, a.id).toBeGreaterThan(0);
    for (const r of ROLES) if (r.night) { expect(turnsOf(r.id).length, r.id).toBeGreaterThan(0); expect(stepTurns(r.id)).toHaveLength(r.steps!.length); }
  });
  it("a character's script is derived from its actions, and is step for step what it was", () => {
    for (const r of ROLES) {
      expect(r.steps?.map(s => s.id) ?? null, r.id).toEqual(LEGACY[r.id] ? LEGACY[r.id].slice(1) : null);
      if (r.night) expect(r.steps).toEqual(r.night.flatMap(a => NIGHT_ACTION[a].steps));
    }
    expect(Object.keys(LEGACY).sort()).toEqual(ROLES.filter(r => r.night).map(r => r.id).sort());
  });
  it("twins reference their original's actions, so they share its turn; a rider is performed inside another turn", () => {
    for (const r of ROLES.filter(x => x.twinOf)) expect(turnsOf(r.id), r.id).toEqual(turnsOf(r.twinOf!));
    expect(ROLE.moonsage.night).toBe(ROLE.sage.night);
    // The pack meets as each pack card wakes for its own turn; the Phoenix's kin and the Lure's dress ride in the brood's.
    expect(stepTurns("glamour")).toEqual(["glamour", "glamour"]);
    expect(stepTurns("greyherder")).toEqual(["count", "count"]);
    expect(stepTurns("moonthief")).toEqual(["moonrise"]);
    expect(turnsOf("phoenix")).toEqual(["brood"]);
    expect(stepTurns("lure")).toEqual(["brood", "brood"]);
    expect(performersOf("brood")).toEqual(["phoenix", "kindler", "lure", "falsewitness", "embercarrier", "heavyhand", "heir"]);
    expect(ridersIn("brood", ["lure", "phoenix", "sage"]).map(a => a.id)).toEqual(["kin", "lure"]);
    expect(performersOf("read", ["moonsage", "centaur"])).toEqual(["moonsage"]);
  });
  it("says what a script asks of its performer", () => {
    expect(actionTraits(NIGHT_ACTION.pack)).toEqual({ automatic: true, optional: false, conditional: false });
    expect(actionTraits(NIGHT_ACTION.wolves)).toEqual({ automatic: false, optional: true, conditional: true });
    expect(actionTraits(NIGHT_ACTION.rustle)).toEqual({ automatic: false, optional: false, conditional: false });
    expect(actionTraits(NIGHT_ACTION.kin).conditional).toBe(true);
  });
});

describe("the default night order is derived", () => {
  it("pins the default order of the full roster", () => {
    expect(defaultOrder(ALL)).toEqual([
      "glean", "echo",
      "brood", "wolves", "stalk", "glamour", "moonrise", "wisp", "track", "veil", "fog", "mirage", "whisper",
      "egg", "read", "attest", "glance", "proclaim", "forge",
      "poach", "rustle", "steal", "lift", "drift", "shoe", "stampede",
      "count", "bond",
      "lateswap",
      "watch", "listen", "bite",
    ]);
    expect(defaultOrder(ALL)).toEqual(TURN_ACTIONS.map(a => a.id)); // the tie-break: phase, then declaration
    expect(nightTurns(ALL)).toEqual(defaultOrder(ALL));
  });
  it("is exactly the order the wake numbers gave, for the full roster and for any deck", () => {
    expect(defaultOrder(ALL)).toEqual(legacyOrder(ALL));
    for (let seed = 1; seed <= 400; seed++) { const deck = randomDeck(seed); expect(defaultOrder(deck), deck.join()).toEqual(legacyOrder(deck)); }
  });
  it("breaks no declared constraint, for any deck", () => {
    expect(orderIssues(ALL, defaultOrder(ALL))).toEqual([]);
    for (let seed = 1; seed <= 200; seed++) { const deck = randomDeck(seed); expect(orderIssues(deck, defaultOrder(deck)), deck.join()).toEqual([]); }
  });
  it("follows the phases in order, and a declared constraint beats the tie-break", () => {
    const ranks = defaultOrder(ALL).map(id => NIGHT_PHASES.findIndex(p => p.id === NIGHT_ACTION[id].phase));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    // An action declared out of place still lands where its constraints put it: say the count must precede the reading.
    const deck = ["sage", "centaur", "herder"], count = NIGHT_ACTION.count;
    expect(defaultOrder(deck)).toEqual(["read", "glance", "count"]);
    count.before = [{ action: "read", level: "warn", why: "A test constraint: the count comes before the reading." }];
    try {
      expect(defaultOrder(deck)).toEqual(["glance", "count", "read"]); // "glance" is free and earliest; "read" waits for "count"
      expect(orderIssues(deck, defaultOrder(deck))).toEqual([]);
      expect(orderIssues(deck, ["read", "glance", "count"]).map(i => [i.rule, i.at, i.others])).toEqual([["count-before-read", "count", ["read"]]]);
      // Constraints that contradict each other (the count before the reading, the reading before the count) cannot both
      // hold: the tie-break then decides, so the order is still deterministic.
      NIGHT_ACTION.read.before = [{ action: "count", level: "warn", why: "A test constraint that contradicts the other." }];
      expect(defaultOrder(deck)).toEqual(["glance", "read", "count"]);
    } finally { delete count.before; delete NIGHT_ACTION.read.before; }
    expect(defaultOrder(deck)).toEqual(["read", "glance", "count"]);
  });
  it("gives one turn per action in the deck, dealt or not, and none to riders", () => {
    expect(nightTurns(["moonthief", "sage", "chiron"])).toEqual(["moonrise", "read"]);
    expect(nightTurns(["phoenix", "centaur"])).toEqual(["brood", "glance"]); // the brood's turn exists for a lone Phoenix
    expect(nightTurns(["chiron", "signet"])).toEqual([]);
    for (const a of NIGHT_ACTIONS.filter(x => x.rides !== undefined)) expect(defaultOrder(ALL)).not.toContain(a.id);
  });
});

describe("seeded nights are unchanged under the default order", () => {
  const RULESETS: Partial<Rules>[] = [{}, { census: "three" }, { nightNoise: 35 }, { phoenixKnowsKindlers: true, mandatorySteps: true }, { census: "allButOne", eavesdropGhost: false, nightNoise: 10, packCovers: true }];
  /** A whole seeded night (queued run, then forced, a stream per moment as on the server), as it was recorded before this change. */
  function golden(seed: number): string {
    const r = seededRng(seed);
    const players = 3 + Math.floor(r() * 8), center = 3 + Math.floor(r() * 4);
    const cards = seed % 7 === 0 ? shuffle(ALL, r) : shuffle(ROLES.flatMap(x => [x.id, x.id]), r).slice(0, players + center);
    const s = dealFixed(cards, seed % 7 === 0 ? 12 : players, RULESETS[seed % RULESETS.length]);
    const log: LogEntry[] = [];
    const seats: NightSeat[] = s.dealt.map(() => ({ plan: {}, progress: freshProgress() }));
    const turns = nightTurns(cards);
    turns.forEach((action, turn) => { log.push(...runTurn(s, action, seats, turn + 1, seededRng(seed * 1000 + turn * 2), log)); log.push(...runTurn(s, action, seats, turn + 1, seededRng(seed * 1000 + turn * 2 + 1), log, { force: true })); });
    log.push(...dawn(s, cards, turns.length + 1, seededRng(seed + 77)));
    return fnv(JSON.stringify({ turns: turns.length, log, shown: s.shown, marks: s.marks, cards: s.cards, center: s.center, tokens: s.tokens, veils: s.veils, bitten: s.bitten, adopted: s.adopted, ph: s.phoenixInst }));
  }
  it("60 seeded nights (every card, five rule sets, forced moves, noise, ghosts) hash to what they did before night actions", () => {
    expect(Array.from({ length: 60 }, (_, i) => golden(i + 1))).toEqual(["697e5bfe", "66f098eb", "80148828", "50fad03d", "1b5fcccf", "2c0d6ecc", "19e213d0", "be25d3f0", "b21e9346", "3501c565", "da6b548c", "6bbd8c64", "e250e8e5", "750de080", "b900c832", "46817727", "1c788216", "5d980d4a", "d6750c4a", "43b60e5f", "94b2d8e3", "5a83157f", "8bf748d3", "7e15deb4", "4970abd0", "26826fb6", "517bec13", "8a5ab582", "bf00c265", "0e9b9ef8", "cf16751f", "f7426d2a", "a533ca9a", "9b670ac1", "7702a964", "ea4f2123", "eb71c64a", "bb0da437", "4b2fd6ed", "c746fb2c", "a154e7e7", "edf1e29b", "e8ac69dc", "c81ba259", "d7320285", "03d1ec9b", "f1f6d1ed", "003b098e", "eb72b60e", "84052ef4", "e5a5e350", "1443fe47", "be015a7d", "6e869253", "6692fdf9", "6bd8976a", "0ba956fe", "d8357870", "06372147", "fb0cfe51"]);
  });

  /** A scenario as the server fingerprints it (convex/game.ts): deal, night seed, rules, order, the night. */
  function scenario(seed: number, order?: string[]) {
    const r = seededRng(seed * 31);
    const cards = shuffle(ROLES.flatMap(x => [x.id, x.id]), r).slice(0, 11);
    const s = dealFixed(cards, 7, RULESETS[seed % 4], order);
    const log: LogEntry[] = [];
    const seats: NightSeat[] = s.dealt.map(() => ({ plan: {}, progress: freshProgress() }));
    const turns = orderOf(s);
    turns.forEach((action, i) => { const turn = i + 1; log.push(...runTurn(s, action, seats, turn, seededRng(seed * 1000 + turn * 2), log)); log.push(...runTurn(s, action, seats, turn, seededRng(seed * 1000 + turn * 2 + 1), log, { force: true })); });
    log.push(...dawn(s, cards, turns.length + 1, seededRng(seed + 77)));
    return { cards, s, log, fingerprint: scenarioFingerprint(s, log, turns.length + 1, seed * 7) };
  }
  it("scenario fingerprints recorded before night actions are unchanged", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(seed => scenario(seed).fingerprint)).toEqual(["4284bda756748438", "1fd91c8652fbe9f5", "a8865e36ad14989f", "888d22ebb991c312", "6e1260aaadd8af41", "3d469005dc401a90", "206d03eca18e52bf", "71ec4c34ca21ec41"]);
  });
  it("the order in force is part of the fingerprint: a custom order changes it, the default order spelled out does not", () => {
    for (const seed of [1, 2, 3]) {
      const base = scenario(seed), order = defaultOrder(base.cards);
      expect(scenario(seed, order).fingerprint).toBe(base.fingerprint);
      const swapped = [...order.slice(0, -2), order[order.length - 1], order[order.length - 2]];
      const other = scenario(seed, swapped);
      expect(orderOf(other.s)).toEqual(swapped);
      expect(other.fingerprint).not.toBe(base.fingerprint);
      expect(scenario(seed, swapped).fingerprint).toBe(other.fingerprint); // and a custom order replays exactly
    }
  });
});

describe("a table's own order", () => {
  const deck = ["werewolf", "glamour", "sage", "centaur", "rustler", "spooker", "herder", "sentry", "chiron"];
  const base = ["wolves", "glamour", "read", "glance", "rustle", "stampede", "count", "watch"];
  it("is the default without one, and is a list of the deck's action ids with one", () => {
    expect(nightSchedule(deck)).toEqual(base);
    expect(nightSchedule(deck, [])).toEqual(base);
    expect(nightSchedule(deck, null)).toEqual(base);
    const mine = ["wolves", "glamour", "glance", "read", "stampede", "rustle", "count", "watch"];
    expect(nightSchedule(deck, mine)).toEqual(mine);
    expect(isDefaultOrder(deck, mine)).toBe(false);
    expect(isDefaultOrder(deck, base)).toBe(true);
  });
  it("ignores unknown ids, riders, repeats and actions not in the deck", () => {
    expect(nightSchedule(deck, ["nonsense", "pack", "bite", "watch", "watch", ...base.filter(x => x !== "watch")])).toEqual(["watch", ...base.filter(x => x !== "watch")]);
  });
  it("puts an action the list leaves out in its default place: just before the first listed action that follows it by default", () => {
    // The host listed four turns; the rest keep their default places among them.
    expect(nightSchedule(deck, ["watch", "read", "glance", "wolves"])).toEqual(["glamour", "rustle", "stampede", "count", "watch", "read", "glance", "wolves"]);
    expect(nightSchedule(deck, ["read", "glamour"])).toEqual(["wolves", "read", "glamour", "glance", "rustle", "stampede", "count", "watch"]);
    // A card added to the deck later slots in by the default rules, around the host's own order.
    const mine = ["wolves", "glamour", "glance", "read", "stampede", "rustle", "count", "watch"];
    expect(nightSchedule([...deck, "gleaner"], mine)).toEqual(["glean", ...mine]);
    expect(nightSchedule([...deck, "wisp"], mine)).toEqual(["wolves", "glamour", "wisp", "glance", "read", "stampede", "rustle", "count", "watch"]);
    expect(nightSchedule([...deck, "biter"], mine)).toEqual([...mine, "bite"]);
    expect(nightSchedule([...deck, "drifter"], mine)).toEqual(["wolves", "glamour", "glance", "read", "drift", "stampede", "rustle", "count", "watch"]);
    // A card taken out of the deck simply drops out.
    expect(nightSchedule(deck.filter(r => r !== "spooker"), mine)).toEqual(mine.filter(x => x !== "stampede"));
  });
  it("moves one action to a position", () => {
    expect(moveInOrder(base, "watch", 1)).toEqual(["watch", ...base.slice(0, -1)]);
    expect(moveInOrder(base, "wolves", 99)).toEqual([...base.slice(1), "wolves"]);
    expect(moveInOrder(base, "read", 3)).toEqual(base);
  });
});

describe("validate, do not forbid", () => {
  const deck = ["werewolf", "glamour", "sage", "centaur", "herald", "forger", "rustler", "spooker", "herder", "latecomer", "sentry", "eavesdropper", "biter", "gleaner"];
  const base = defaultOrder(deck);
  const issue = (order: string[], rule: string) => orderIssues(deck, order).find(i => i.rule === rule);
  it("warns, naming the consequence, when a look is placed before the disguise meant to fool it", () => {
    const order = moveInOrder(base, "read", base.indexOf("glamour") + 1);
    const i = issue(order, "disguise-before-looks")!;
    expect(i).toMatchObject({ level: "warn", at: "glamour", others: ["read"] });
    expect(i.text).toBe("\"Read a card\" would look before \"Cast a glamour\" casts its disguise, so \"Cast a glamour\" could never fool that look.");
    expect(nightOrderProblem(deck, order)).toBeNull(); // a warning never refuses the order
    // The Werewolf team's own looks see the truth, so a wolf's look before a disguise is no issue.
    expect(orderIssues(["werewolf", "glamour", "biter", "sage"], ["wolves", "bite", "glamour", "read"]).filter(x => x.rule === "disguise-before-looks")).toEqual([]);
  });
  it("warns about every other broken constraint with its own consequence", () => {
    expect(issue(moveInOrder(base, "read", base.length), "looks-before-moves")!.text).toMatch(/"Read a card" would come after "Peek and trade", "Stampede" and "Arrive late": it would see cards that have already been moved/);
    expect(issue(moveInOrder(base, "count", base.indexOf("rustle") + 1), "moves-before-aftermath")!.text).toMatch(/"Count the strays" would come before "Peek and trade"/);
    expect(issue(moveInOrder(base, "lateswap", base.indexOf("rustle") + 1), "moves-before-late")!.text).toMatch(/"Arrive late" is meant to be the last move of the night/);
    expect(issue(moveInOrder(base, "watch", base.indexOf("stampede") + 1), "moves-before-watch")!.text).toMatch(/"Check the watch" would come before "Stampede", and would not notice/);
    expect(issue(moveInOrder(base, "listen", base.indexOf("read") + 1), "night-before-listen")!.text).toMatch(/"Overhear a role" copies only what has already happened: placed before "Read a card"/);
    expect(issue(moveInOrder(base, "bite", base.indexOf("rustle") + 1), "moves-before-bite")!.text).toMatch(/binds to a seat/);
    expect(issue(moveInOrder(base, "forge", base.indexOf("proclaim") + 1), "forge-after-proclaim")!.text).toMatch(/forger sees the proclamations made so far/);
    expect(orderIssues(["gleaner", "echo", "sage"], ["echo", "glean", "read"])[0]).toMatchObject({ rule: "echo-after-glean", level: "warn" });
    for (const r of ORDER_RULES) expect(r.says, r.id).toMatch(/\.$/);
  });
  it("blocks only what the engine cannot run: a copy scheduled after an action the copier might have copied", () => {
    const order = moveInOrder(base, "glean", 3);
    const i = orderIssues(deck, order)[0];
    expect(i).toMatchObject({ rule: "copy-first", level: "block", at: "glean", others: ["wolves", "glamour"] });
    expect(nightOrderProblem(deck, order)).toMatch(/cannot be played: "Glean a role" would come after "The Werewolves wake" and "Cast a glamour"\. A copier performs its copied role's action in that action's own turn/);
    expect(orderIssues(deck, order).filter(x => x.level === "block")).toHaveLength(1);
    // Everything else, however odd, is playable: the night backwards except for the copy.
    const backwards = ["glean", ...base.filter(x => x !== "glean").reverse()];
    expect(nightOrderProblem(deck, backwards)).toBeNull();
    expect(orderIssues(deck, backwards).length).toBeGreaterThan(5);
    expect(nightOrderProblem(deck, null)).toBeNull();
  });
  it("describes the order in force for a list: performers from the deck only, riders, positions, issues on their rows", () => {
    const small = ["moonsage", "lure", "phoenix", "glamour", "centaur"];
    const d = describeOrder(small, ["glance", "brood", "glamour", "read"]);
    expect(d.isDefault).toBe(false);
    expect(d.default).toEqual(["brood", "glamour", "read", "glance"]);
    expect(d.turns.map(t => [t.position, t.action.id, t.performers, t.riders.map(r => r.id), t.defaultPosition])).toEqual([
      [1, "glance", ["centaur"], [], 4], [2, "brood", ["phoenix", "lure"], ["kin", "lure"], 1], [3, "glamour", ["glamour"], ["pack"], 2], [4, "read", ["moonsage"], [], 3],
    ]);
    expect(d.turns[1].issues.map(i => i.rule)).toEqual(["disguise-before-looks"]); // the Lure dresses a card inside the brood's turn
    expect(describeOrder(small).isDefault).toBe(true);
    expect(describeOrder(small).issues).toEqual([]);
  });
});

describe("the engine runs the order in force", () => {
  it("records the order at the deal, and the schedule decides what a look sees", () => {
    // Seat 0 Sage reads seat 1; seat 2 Spooker rotates seats 1, 3 and a centre card. By default the Sage reads the dealt card.
    const cards = ["sage", "centaur", "spooker", "werewolf", "herder", "chiron", "signet"];
    const plans: Record<number, Plan> = { 0: { read: always(P(1)) }, 2: { stampede: always(P(1), P(3), { k: "c", i: 0 }) } };
    const run = (order?: string[]) => {
      const s = dealFixed(cards, 4, {}, order);
      const log: LogEntry[] = [], seats: NightSeat[] = s.dealt.map((_, i) => ({ plan: plans[i] ?? {}, progress: freshProgress() }));
      orderOf(s).forEach((a, i) => log.push(...runTurn(s, a, seats, i + 1, seededRng(5 + i), log, { force: true })));
      return { s, log, saw: log.find(e => e.seat === 0 && e.ev.kind === "look")!.ev };
    };
    const byDefault = run();
    expect(orderOf(byDefault.s)).toEqual(["wolves", "read", "glance", "stampede", "count"]);
    expect(byDefault.saw).toMatchObject({ roles: ["centaur"] });
    const mine = ["wolves", "stampede", "read", "glance", "count"];
    expect(orderIssues(cards, mine).map(i => i.rule)).toEqual(["looks-before-moves", "looks-before-moves"]);
    const custom = run(mine);
    expect(orderOf(custom.s)).toEqual(mine);
    expect(custom.saw).toMatchObject({ roles: ["herder"] }); // the stampede has already carried centre card 1 to seat 1
    expect(custom.log.filter(e => e.seat >= 0).map(e => [e.turn, e.role])).toEqual(expect.arrayContaining([[2, "spooker"], [3, "sage"]]));
    expect(JSON.stringify(run(mine).log)).toBe(JSON.stringify(custom.log)); // seeded: a custom order replays exactly
  });
  it("a copier performs its copied action in that action's turn, wherever the host put it", () => {
    const cards = ["gleaner", "werewolf", "centaur", "sentry", "sage", "herder"];
    const order = ["glean", "wolves", "watch", "glance", "read", "count"];
    const s = dealFixed(cards, 3, {}, order);
    const seats: NightSeat[] = s.dealt.map((_, i) => ({ plan: (i === 0 ? { glean: always({ k: "c", i: 0 }) } : {}) as Plan, progress: freshProgress(), adoptPlans: {} }));
    const log: LogEntry[] = [];
    orderOf(s).forEach((a, i) => log.push(...runTurn(s, a, seats, i + 1, seededRng(9 + i), log, { force: true })));
    expect(s.adopted).toEqual({ 0: "sentry" });
    expect(actorsOf(s, "watch")).toEqual([{ seat: 0, as: "sentry" }]);
    expect(log.find(e => e.seat === 0 && e.ev.kind === "moved")).toMatchObject({ turn: 3, role: "sentry" });
  });
  it("a character may perform several actions in several turns, each in its own; one scheduled out of sequence waits for the one before it", () => {
    // A test character with two turn actions (no card has two today): it reads a card, then checks the watch.
    const twice: RoleDef = { id: "testtwice", name: "Test Twice", team: "centaur", tags: [], max: 12, card: "", library: "extended", blurb: "", rules: "", night: ["read", "watch"] };
    twice.steps = twice.night!.flatMap(a => NIGHT_ACTION[a].steps);
    ROLES.push(twice); ROLE.testtwice = twice;
    try {
      expect(turnsOf("testtwice")).toEqual(["read", "watch"]);
      expect(stepTurns("testtwice")).toEqual(["read", "watch"]);
      const cards = ["testtwice", "werewolf", "spooker", "centaur", "chiron", "signet"];
      const go = (order?: string[]) => {
        const s = dealFixed(cards, 3, {}, order);
        const seats: NightSeat[] = s.dealt.map((_, i) => ({ plan: (i === 0 ? { read: always(P(1)) } : i === 2 ? { stampede: always(P(0), P(1), { k: "c", i: 0 }) } : {}) as Plan, progress: freshProgress() }));
        const log: LogEntry[] = [];
        orderOf(s).forEach((a, i) => log.push(...runTurn(s, a, seats, i + 1, seededRng(3 + i), log, { force: true })));
        return { s, seats, mine: log.filter(e => e.seat === 0).map(e => [e.turn, e.step, e.ev.kind]) };
      };
      const d = go();
      expect(orderOf(d.s)).toEqual(["wolves", "read", "glance", "stampede", "watch"]);
      expect(d.mine).toEqual([[2, "read", "look"], [5, "watch", "moved"]]);
      expect(d.seats[0].progress.done).toBe(true);
      // The watch scheduled before the reading: the character lists the reading first, so the watch waits for it.
      const late = go(["wolves", "watch", "glance", "stampede", "read"]);
      expect(late.mine).toEqual([[5, "read", "look"], [5, "watch", "moved"]]);
      // And a step is never run early: taking only the reading's turn leaves the watch for later.
      const s = dealFixed(cards, 3), progress = freshProgress();
      const first = advance(s, 0, { read: always(P(1)) }, progress, 2, seededRng(1), { action: "read", force: true });
      expect(first.map(e => e.step)).toEqual(["read"]);
      expect(progress).toMatchObject({ step: 1, done: false });
      expect(advance(s, 0, {}, progress, 5, seededRng(1), { action: "watch", force: true }).map(e => e.step)).toEqual(["watch"]);
      expect(progress.done).toBe(true);
    } finally { ROLES.pop(); delete ROLE.testtwice; }
  });
  it("a game dealt before the order was recorded runs in the default order", () => {
    const s = dealFixed(["sage", "werewolf", "centaur", "herder", "chiron", "signet"], 3);
    delete s.order;
    expect(orderOf(s)).toEqual(["wolves", "read", "glance", "count"]);
  });
});

describe("the night order through the command registry", () => {
  const deck = ["werewolf", "glamour", "sage", "centaur", "gleaner", "chiron"];
  const ctx = (over: Partial<CommandContext> = {}): CommandContext => ({ ...HOME_CONTEXT, phase: "lobby", member: true, host: true, players: 3, center: 3, deck, ...over });
  it("the host sets, moves and resets the order in the lobby; nobody else, and not during a game", () => {
    for (const id of ["setup.setNightOrder", "setup.moveNightAction", "setup.resetNightOrder"]) {
      expect(COMMAND[id]).toMatchObject({ caller: "host", contexts: ["lobby"], runs: "server", perceivable: true });
      expect(availability(COMMAND[id], ctx({ host: false, nightOrder: ["glean", "read", "wolves", "glamour", "glance"] }))).toMatchObject({ ok: false, reason: "Only the host can do this." });
      expect(availability(COMMAND[id], ctx({ phase: "night", nightOrder: ["glean", "read", "wolves", "glamour", "glance"] })).ok).toBe(false);
    }
    expect(availability(COMMAND["setup.setNightOrder"], ctx(), { order: ["glean", "read", "wolves", "glamour", "glance"] })).toEqual({ ok: true }); // a warning does not refuse
    expect(availability(COMMAND["setup.setNightOrder"], ctx(), { order: ["nonsense"] })).toEqual({ ok: true }); // unknown ids fall back to the default
    expect(availability(COMMAND["setup.setNightOrder"], ctx({ deck: ["chiron", "signet"] }), { order: [] })).toMatchObject({ ok: false, reason: "No card in the deck acts at night." });
  });
  it("refuses only an order the engine cannot run, saying why", () => {
    const refused = availability(COMMAND["setup.setNightOrder"], ctx(), { order: ["wolves", "glean", "glamour", "read", "glance"] });
    expect(refused).toMatchObject({ ok: false });
    expect(!refused.ok && refused.reason).toMatch(/cannot be played: "Glean a role" would come after "The Werewolves wake"/);
    expect(availability(COMMAND["setup.moveNightAction"], ctx(), { action: "glean", position: 2 })).toMatchObject({ ok: false });
    expect(availability(COMMAND["setup.moveNightAction"], ctx(), { action: "read", position: 2 })).toEqual({ ok: true });
    expect(availability(COMMAND["setup.moveNightAction"], ctx(), { action: "bite", position: 1 })).toMatchObject({ ok: false, reason: expect.stringMatching(/no night action "bite" in this deck/) });
    expect(availability(COMMAND["setup.moveNightAction"], ctx(), { action: "read", position: 9 })).toMatchObject({ ok: false, reason: expect.stringMatching(/position from 1 to 5/) });
  });
  it("reset is offered only when the order was changed; the game cannot start in an order that cannot be played", () => {
    expect(availability(COMMAND["setup.resetNightOrder"], ctx())).toMatchObject({ ok: false, reason: "The night already runs in the default order." });
    expect(availability(COMMAND["setup.resetNightOrder"], ctx({ nightOrder: ["glean", "read", "wolves", "glamour", "glance"] }))).toEqual({ ok: true });
    expect(availability(COMMAND["game.start"], ctx({ nightOrder: ["glean", "read", "wolves", "glamour", "glance"] }))).toEqual({ ok: true });
    // The host ordered a deck with no copier, then added one: it slots in first by the default rules, so the game starts.
    expect(availability(COMMAND["game.start"], ctx({ nightOrder: ["read", "wolves", "glamour", "glance"] }))).toEqual({ ok: true });
    expect(availability(COMMAND["game.start"], ctx({ nightOrder: ["read", "glean", "wolves", "glamour", "glance"] }))).toMatchObject({ ok: false, reason: expect.stringMatching(/night order cannot be played/) });
  });
});
