import { describe, expect, it } from "vitest";
import { availability, COMMAND, HOME_CONTEXT, type CommandContext } from "./commands";
import { actorsOf, advance, dawn, dealFixed, freshProgress, heldRoles, nightTurns, orderOf, resolveNight, runTurn, seededRng, shuffle, validDecision, type LogEntry, type NightSeat, type Plan, type StepPlan } from "./engine";
import { scenarioFingerprint } from "./fingerprint";
import { actionTraits, isCopy, isMutating, NIGHT_ACTION, NIGHT_ACTIONS, NIGHT_PHASES } from "./nightActions";
import { canUnpack, copiesOf, defaultOrder, describeOrder, entryAction, isDefaultOrder, moveInOrder, nightOrderProblem, nightSchedule, ORDER_RULES, orderIssues, ownActions, performersOf, stepTurns, turnsOf, unpackInOrder } from "./nightOrder";
import { knowsWolves, ROLE, ROLES, type RoleDef, type Slot } from "./roles";
import { DEFAULT_RULES, RULE_DEF } from "./settings";
import { nightTimeline } from "./timeline";

const P = (i: number): Slot => ({ k: "p", i });
const C = (i: number): Slot => ({ k: "c", i });
const always = (...targets: Slot[]): StepPlan => ({ branches: [], otherwise: { kind: "pick", targets } });
const ALL = ROLES.map(r => r.id);
const streams = (seed: number) => (label: string) => { let h = seed; for (const c of label) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return seededRng(h); };
/** A whole night resolved at once from these plans (per-actor streams), then dawn. */
function night(cards: string[], players: number, plans: Record<number, Plan> = {}, opts: { order?: string[]; rules?: object; seed?: number; adopt?: Record<number, Record<string, Plan>>; bind?: number } = {}) {
  const s = dealFixed(cards, players, opts.rules ?? {}, opts.order, opts.bind === undefined ? undefined : seededRng(opts.bind));
  const seats: NightSeat[] = s.dealt.map((_, i) => ({ plan: plans[i] ?? {}, progress: freshProgress(), adoptPlans: opts.adopt?.[i] ?? {} }));
  const log = resolveNight(s, seats, streams(opts.seed ?? 1));
  log.push(...dawn(s, cards, orderOf(s).length + 1, seededRng(77)));
  return { s, seats, log };
}

/**
 * The night as it was before night actions existed, recorded from that code: each night role's wake number and the ids
 * of its steps. The numbers are gone from the role data; they live on here only to prove the derived order keeps them.
 */
const LEGACY: Record<string, [number, ...string[]]> = {
  werewolf: [10, "pack", "scent"], stalkinghorse: [11, "pack", "scent"], glamour: [12, "pack", "glamour"], moonthief: [13, "pack"], tracker: [15, "pack", "track"], whisperer: [20],
  forger: [42, "witness", "forge"], spooker: [55, "stampede"], eavesdropper: [93, "pack", "listen"], biter: [96, "pack", "sniff", "bite"], wisp: [14, "wisp"], mistweaver: [16, "veil"], fogbank: [17, "fog"],
  poacher: [44, "poach"], sage: [30, "read"], centaur: [35, "glance"], herald: [40, "proclaim"], notary: [32, "read"], rustler: [45, "peek", "trade"], farrier: [50, "peek", "shoe"], cutpurse: [46, "steal"],
  pickpocket: [47, "lift"], drifter: [48, "drift"], herder: [80, "tally"], latecomer: [88, "swap"], sentry: [90, "watch"], phoenix: [5, "kin"], kindler: [5, "gather"], lure: [5, "gather", "follow", "lure"],
  falsewitness: [5, "gather"], embercarrier: [5, "gather", "carry"], heavyhand: [5, "gather"], heir: [5, "gather"], cuckoo: [25, "peek", "egg"], oxpecker: [85, "bond"], gleaner: [2, "glean"], echo: [3, "echo"],
  moonsage: [30, "read"], duncentaur: [35, "glance"], paleherald: [40, "proclaim"], duskrustler: [45, "peek", "trade"], hollowsage: [30, "read"], strayherder: [80, "tally"], mirage: [18, "pack", "mirage"],
  greyherder: [80, "pack", "tally"], drover: [55, "stampede"], wrangler: [52, "wrangle"], horsethief: [52, "wrangle"], matchmaker: [53, "eye", "match"], gadfly: [35, "glance"], stablemate: [47, "jostle"], nomad: [49, "wander"], ostler: [51, "peek", "stable"], denkeeper: [82, "den"],
  palefoal: [10, "pack", "scent"], assayer: [31, "compare"], firefly: [35, "glance"], brander: [5, "gather", "brand"], picket: [93, "picket"], showpony: [97, "preen"], stoker: [5, "gather", "stoke"],
  yokemate: [9, "yoke"], sire: [19, "pack", "scent", "sire"], keeneye: [30, "pack", "scent", "pry"], stargazer: [30, "player", "centre"], brumby: [52, "bolt"],
  nightmare: [97, "wake"], groom: [97, "tend"], torchbearer: [97, "unmask"], dewreader: [97, "dew"],
  apprentice: [31, "sense", "read"], turncoat: [31, "look1", "look2"], outrider: [97, "flank"], strayoutrider: [97, "flank"],
};
/** The cards that learn something after the bite (their actions, in the last phase), which an overheard copy waits for. */
const waitsForDawn = (r: string) => !!ROLE[r].night?.some(a => ["flank", "wake", "tend", "unmask", "dew", "preen"].includes(NIGHT_ACTION[a].mirrors ?? a));
const randomDeck = (seed: number) => { const r = seededRng(seed); return shuffle(ROLES.flatMap(x => [x.id, x.id]), r).slice(0, 6 + Math.floor(r() * 12)); };

describe("night actions are entities of their own", () => {
  it("every action has an id, a name, a public description, a phase and a script; ids are unique", () => {
    expect(new Set(NIGHT_ACTIONS.map(a => a.id)).size).toBe(NIGHT_ACTIONS.length);
    for (const a of NIGHT_ACTIONS) {
      expect(a.name.length, a.id).toBeGreaterThan(2);
      expect(a.description, a.id).toMatch(/\.$/);
      expect(NIGHT_PHASES.some(p => p.id === a.phase), a.id).toBe(true);
      expect(a.steps.length, a.id).toBeGreaterThan(0);
      for (const l of [...(a.after ?? []), ...(a.before ?? [])]) { expect(NIGHT_ACTION[l.action], `${a.id} → ${l.action}`).toBeDefined(); expect(l.why.length).toBeGreaterThan(20); }
      // The public texts never say who performs an action at a table.
      expect(`${a.name} ${a.description}`).not.toMatch(/seat \d|\byou\b/i);
      expect(performersOf(a.id).length, a.id).toBeGreaterThan(0);
    }
  });
  it("most characters have one action; a second only for a group action they take part in, never two of their own", () => {
    for (const r of ROLES) {
      for (const a of r.night ?? []) expect(NIGHT_ACTION[a], `${r.id} → ${a}`).toBeDefined();
      expect(ownActions(r.id).length, r.id).toBeLessThanOrEqual(1);
      expect((r.night ?? []).filter(a => NIGHT_ACTION[a].group).length, r.id).toBeLessThanOrEqual(1);
    }
    expect(ROLE.chiron.night).toBeUndefined();
    expect(ROLE.sage.night).toEqual(["read"]);
    expect(ROLE.biter.night).toEqual(["pack", "bite"]); // the pack's awakening, then one own action holding all its own steps
    expect(ROLE.moonthief.night).toEqual(["pack"]);
    expect(ROLE.rustler.night).toEqual(["rustle"]); // peek, then decide: one indivisible action
    expect(NIGHT_ACTION.rustle.steps.map(s => s.id)).toEqual(["peek", "trade"]);
    expect(ROLES.filter(r => !knowsWolves(r) && (r.night?.length ?? 0) > 1).map(r => r.id).sort()).toEqual(["biter", "brander", "eavesdropper", "embercarrier", "glamour", "greyherder", "keeneye", "lure", "mirage", "palefoal", "sire", "stalkinghorse", "stoker", "tracker", "werewolf"]);
  });
  it("a group action is one action for a collection of characters: the pack, the allies, the brood", () => {
    expect(performersOf("allies")).toEqual(ROLES.filter(knowsWolves).map(r => r.id));
    expect(NIGHT_ACTIONS.filter(a => a.group).map(a => a.id)).toEqual(["brood", "pack", "allies", "yoke"]);
    // The Sleeper is one of the pack, but sleeps through its waking.
    expect(performersOf("pack")).toEqual(ROLES.filter(r => r.tags.includes("pack") && r.id !== "sleeper").map(r => r.id));
    expect(performersOf("brood")).toEqual(ROLES.filter(r => r.tags.includes("kindler")).map(r => r.id));
    // Every other action belongs to one character: no two roles share a place in the night.
    for (const a of NIGHT_ACTIONS.filter(x => !x.group)) expect(performersOf(a.id), a.id).toHaveLength(1);
    expect(performersOf("read", ["moonsage", "centaur"])).toEqual([]);
    expect(performersOf("read-moonsage", ["moonsage", "centaur"])).toEqual(["moonsage"]);
  });
  it("a mirror does its original's script in a turn of its own, by default right after it, and a table can move either", () => {
    const mirrors = NIGHT_ACTIONS.filter(a => a.mirrors);
    for (const r of ROLES.filter(x => x.twinOf)) expect(ownActions(r.id).map(a => NIGHT_ACTION[a].mirrors), r.id).toEqual(ownActions(r.twinOf!));
    for (const m of mirrors) {
      const [mirror] = performersOf(m.id), [original] = performersOf(m.mirrors!), deck = [mirror, original];
      expect(m.steps, m.id).toEqual(NIGHT_ACTION[m.mirrors!].steps);
      const order = defaultOrder(deck);
      expect(order.indexOf(m.id), m.id).toBe(order.indexOf(m.mirrors!) + 1);
      const apart = moveInOrder(order, m.id, 1);
      expect(nightSchedule(deck, apart), m.id).toEqual(apart);
    }
    // In the whole roster too, each family of mirrors stands together.
    const all = defaultOrder(ALL);
    for (const base of new Set(mirrors.map(m => m.mirrors!))) {
      const at = all.flatMap((id, i) => id === base || NIGHT_ACTION[id].mirrors === base ? [i] : []);
      expect(at[at.length - 1] - at[0], base).toBe(at.length - 1);
    }
  });
  it("a mirror keeps what its original's place needs, and follows it in an order saved before it had an entry", () => {
    expect(defaultOrder(["apprentice", "moonsage"])).toEqual(["allies", "read-moonsage", "apprentice"]);
    expect(nightSchedule(["sage", "moonsage", "centaur"], ["allies", "glance", "read"])).toEqual(["allies", "glance", "read", "read-moonsage"]);
    expect(nightSchedule(["sage", "moonsage", "hollowsage", "centaur"], ["read", "allies", "glance"])).toEqual(["read", "read-moonsage", "read-hollowsage", "allies", "glance"]);
    // The original's place stands for its mirror when only the mirror is in the deck.
    expect(nightSchedule(["moonsage", "centaur"], ["allies", "glance", "read"])).toEqual(["allies", "glance", "read-moonsage"]);
  });
  it("a character's script is derived from its actions, and is step for step what it was", () => {
    for (const r of ROLES) {
      expect(r.steps?.map(s => s.id) ?? null, r.id).toEqual(LEGACY[r.id] || knowsWolves(r) ? [...(knowsWolves(r) ? ["allies"] : []), ...(LEGACY[r.id] ?? []).slice(1)] : null);
      if (r.night) { expect(r.steps).toEqual(r.night.flatMap(a => NIGHT_ACTION[a].steps)); expect(stepTurns(r.id)).toHaveLength(r.steps!.length); }
    }
    expect(stepTurns("biter")).toEqual(["pack", "bite", "bite"]);
    expect(Object.keys(LEGACY).sort()).toEqual(ROLES.filter(r => ownActions(r.id).length || r.night?.some(a => a !== "allies") || r.id === "whisperer").map(r => r.id).sort());
  });
  it("read-only or mutating is derived from the effects, and copies are the actions with the copy effect", () => {
    const mutating = NIGHT_ACTIONS.filter(isMutating).map(a => a.id);
    expect(mutating).toEqual(["glean", "echo", "lure", "brand", "stoke", "carry", "glamour", "wisp", "veil", "fog", "mirage", "sire", "egg", "turn", "proclaim", "proclaim-paleherald", "forge", "poach", "rustle", "rustle-duskrustler", "steal", "lift", "jostle", "drift", "wander", "shoe", "stable", "wrangle", "wrangle-horsethief", "bolt", "matchmake", "stampede", "stampede-drover", "bond", "lateswap", "bite", "unmask"]);
    for (const a of NIGHT_ACTIONS) {
      const kinds = a.steps.flatMap(s => s.effects.map(e => e.kind));
      expect(isMutating(a), a.id).toBe(kinds.some(k => ["swap", "swapIn", "rotate", "distort", "bite", "mark", "adopt", "convert", "announce", "forge", "reveal"].includes(k)));
      expect(isCopy(a), a.id).toBe(kinds.includes("adopt"));
      // No copy mechanism outside the copy phase, and nothing else inside it: structurally, for any action ever added.
      expect(a.phase === "copy", a.id).toBe(isCopy(a));
    }
    for (const r of ROLES) for (const [i, a] of (r.night ?? []).entries()) if (isCopy(NIGHT_ACTION[a])) expect(i, r.id).toBe(0);
  });
  it("says what a script asks of its performer", () => {
    expect(actionTraits(NIGHT_ACTION.pack)).toEqual({ automatic: true, optional: false, conditional: false });
    expect(actionTraits(NIGHT_ACTION.scent)).toEqual({ automatic: false, optional: true, conditional: true });
    expect(actionTraits(NIGHT_ACTION.rustle)).toEqual({ automatic: false, optional: false, conditional: false });
    expect(actionTraits(NIGHT_ACTION.kin).conditional).toBe(true);
  });
});

describe("the default night order is derived", () => {
  it("pins the default order of the full roster", () => {
    expect(defaultOrder(ALL)).toEqual([
      "glean", "echo",
      "brood", "kin", "lure", "brand", "stoke", "carry", "pack", "allies", "yoke", "scent", "scent-palefoal", "scent-stalkinghorse", "glamour", "wisp", "track", "veil", "fog", "mirage", "sire",
      "egg", "read", "read-moonsage", "read-hollowsage", "pry", "stargaze", "apprentice", "turn", "compare", "attest", "glance", "glance-duncentaur", "glance-firefly", "glance-gadfly", "proclaim", "proclaim-paleherald", "forge",
      "poach", "rustle", "rustle-duskrustler", "steal", "lift", "jostle", "drift", "wander", "shoe", "stable", "wrangle", "wrangle-horsethief", "bolt", "matchmake", "stampede", "stampede-drover",
      "count", "count-strayherder", "count-greyherder", "den", "bond",
      "lateswap",
      "watch", "picket", "bite", "flank", "flank-strayoutrider", "wake", "tend", "unmask", "dew", "preen", "listen",
    ]);
    // The tie-break: phase, then declaration; except that an overheard copy waits for the Outrider's count (declared after it).
    expect(defaultOrder(ALL)).toEqual([...NIGHT_ACTIONS.map(a => a.id).filter(a => a !== "listen"), "listen"]);
    expect(defaultOrder(ALL.filter(r => !waitsForDawn(r))).slice(-3)).toEqual(["picket", "listen", "bite"]);
    expect(nightTurns(ALL)).toEqual(defaultOrder(ALL));
  });
  it("keeps every character's own action where its wake number put it, for the roster and for any deck", () => {
    // The wake number of an action: that of the characters whose own action it is (the pack's: its first member's).
    // One shift since: the Outrider's count waits for the bite, and an overheard copy waits for the count, so with an
    // Outrider in the deck the Eavesdropper's listen follows the bite. So it is with the looks at the night's end.
    const wake = (a: string, deck: string[]) => a === "listen" && deck.some(waitsForDawn) ? 98 : Math.min(...deck.filter(r => LEGACY[r] && (NIGHT_ACTION[a].group ? ROLE[r].night!.includes(a) : ownActions(r).includes(a))).map(r => LEGACY[r][0]));
    for (const deck of [ALL, ...Array.from({ length: 400 }, (_, i) => randomDeck(i + 1))]) {
      const order = defaultOrder(deck), own = order.filter(a => !NIGHT_ACTION[a].group);
      expect(own.map(a => wake(a, deck)), deck.join()).toEqual(own.map(a => wake(a, deck)).sort((x, y) => x - y));
      // A group wakes before any of its members acts on its own.
      for (const g of order.filter(a => NIGHT_ACTION[a].group)) for (const r of deck) if (ROLE[r].night?.includes(g)) for (const a of ownActions(r)) expect(order.indexOf(g)).toBeLessThan(order.indexOf(a));
    }
  });
  it("breaks no declared constraint, for any deck", () => {
    expect(orderIssues(ALL, defaultOrder(ALL))).toEqual([]);
    for (let seed = 1; seed <= 200; seed++) { const deck = randomDeck(seed); expect(orderIssues(deck, defaultOrder(deck)), deck.join()).toEqual([]); }
  });
  it("follows the phases in order, and a declared constraint beats the tie-break", () => {
    const ranks = defaultOrder(ALL).map(id => NIGHT_PHASES.findIndex(p => p.id === NIGHT_ACTION[id].phase));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    const deck = ["sage", "centaur", "herder"], count = NIGHT_ACTION.count;
    expect(defaultOrder(deck)).toEqual(["read", "glance", "count"]);
    count.before = [{ action: "read", level: "warn", why: "A test constraint: the count comes before the reading." }];
    try {
      expect(defaultOrder(deck)).toEqual(["glance", "count", "read"]); // "glance" is free and earliest; "read" waits for "count"
      expect(orderIssues(deck, defaultOrder(deck))).toEqual([]);
      expect(orderIssues(deck, ["read", "glance", "count"]).map(i => [i.rule, i.at, i.others])).toEqual([["count-before-read", "count", ["read"]]]);
      // Constraints that contradict each other cannot both hold: the tie-break then decides, deterministically.
      NIGHT_ACTION.read.before = [{ action: "count", level: "warn", why: "A test constraint that contradicts the other." }];
      expect(defaultOrder(deck)).toEqual(["glance", "read", "count"]);
    } finally { delete count.before; delete NIGHT_ACTION.read.before; }
    expect(defaultOrder(deck)).toEqual(["read", "glance", "count"]);
  });
  it("gives one entry per action in the deck, dealt or not; duplicates are one stack, a twin has its own", () => {
    expect(nightTurns(["moonthief", "sage", "chiron"])).toEqual(["pack", "read"]);
    expect(nightTurns(["phoenix", "centaur"])).toEqual(["kin", "glance"]);
    expect(nightTurns(["chiron", "signet"])).toEqual([]);
    expect(nightTurns(["sage", "sage", "moonsage", "werewolf", "werewolf", "biter"])).toEqual(["pack", "allies", "scent", "read", "read-moonsage", "bite"]);
    expect(copiesOf("read", ["sage", "sage", "moonsage"])).toBe(2);
    expect(copiesOf("pack", ["werewolf", "werewolf", "biter"])).toBe(3);
  });
});

describe("stacks and the table's own order", () => {
  const deck = ["werewolf", "glamour", "sage", "sage", "centaur", "rustler", "rustler", "spooker", "herder", "sentry", "chiron"];
  const base = ["pack", "allies", "scent", "glamour", "read", "glance", "rustle", "stampede", "count", "watch"];
  it("is the default without one; duplicates are stacked by default", () => {
    expect(nightSchedule(deck)).toEqual(base);
    expect(nightSchedule(deck, [])).toEqual(base);
    const mine = ["pack", "allies", "scent", "glamour", "glance", "read", "stampede", "rustle", "count", "watch"];
    expect(nightSchedule(deck, mine)).toEqual(mine);
    expect(isDefaultOrder(deck, mine)).toBe(false);
    expect(isDefaultOrder(deck, base)).toBe(true);
    expect(describeOrder(deck).turns.filter(t => t.count > 1).map(t => [t.entry, t.count, t.group, t.mutating, t.stackable])).toEqual([["pack", 2, true, false, false], ["scent", 1 + 0, false, false, false]].slice(0, 1).concat([["read", 2, false, false, true], ["rustle", 2, false, true, true]]));
  });
  it("a stack unpacks into one entry per copy, which can be placed apart, and re-stacks; a group never unpacks", () => {
    expect(canUnpack("rustle", deck)).toBe(true);
    expect(canUnpack("pack", deck)).toBe(false); // a group action is one thing
    expect(canUnpack("glance", deck)).toBe(false); // a single card
    const unpacked = unpackInOrder(deck, base, "rustle", true);
    expect(unpacked).toEqual(["pack", "allies", "scent", "glamour", "read", "glance", "rustle#1", "rustle#2", "stampede", "count", "watch"]);
    const apart = moveInOrder(unpacked, "rustle#2", 11);
    expect(nightSchedule(deck, apart)).toEqual(["pack", "allies", "scent", "glamour", "read", "glance", "rustle#1", "stampede", "count", "watch", "rustle#2"]);
    expect(unpackInOrder(deck, apart, "rustle", false)).toEqual(base);
    expect(unpackInOrder(deck, base, "pack", true)).toEqual(base);
    // Listing one copy unpacks the stack; a copy the list leaves out follows the last listed one; a copy too many is dropped.
    expect(nightSchedule(deck, ["rustle#2", ...base.filter(x => x !== "rustle")])).toEqual(["rustle#2", "rustle#1", ...base.filter(x => x !== "rustle")]);
    expect(nightSchedule(deck, ["rustle#3", "rustle#1", ...base.filter(x => x !== "rustle")])).toEqual(["rustle#1", "rustle#2", ...base.filter(x => x !== "rustle")]);
    // With one Rustler left in the deck there is no stack: the copies fold back into the action.
    expect(nightSchedule(deck.filter((r, i) => !(r === "rustler" && i === 5)), apart).filter(e => entryAction(e) === "rustle")).toEqual(["rustle"]);
    expect(nightSchedule(deck, ["pack#1", "pack#2", ...base.filter(x => x !== "pack")]).filter(e => entryAction(e) === "pack")).toEqual(["pack"]);
  });
  it("ignores unknown entries and actions not in the deck; a missing action takes its default place", () => {
    expect(nightSchedule(deck, ["nonsense", "bite", "watch", "watch", ...base.filter(x => x !== "watch")])).toEqual(["watch", ...base.filter(x => x !== "watch")]);
    expect(nightSchedule(deck, ["read", "glamour"])).toEqual(["pack", "allies", "scent", "read", "glamour", "glance", "rustle", "stampede", "count", "watch"]);
    const mine = ["pack", "allies", "scent", "glamour", "glance", "read", "stampede", "rustle", "count", "watch"];
    expect(nightSchedule([...deck, "gleaner"], mine)).toEqual(["glean", ...mine]); // a card added later slots in by the default rules
    expect(nightSchedule([...deck, "biter"], mine)).toEqual([...mine, "bite"]);
    expect(nightSchedule(deck.filter(r => r !== "spooker"), mine)).toEqual(mine.filter(x => x !== "stampede" && x !== "allies")); // the Spooker was the only wolf ally
  });
  it("notes that unpacking a read-only stack lets its holders tell their copies apart", () => {
    const order = unpackInOrder(deck, base, "read", true);
    expect(orderIssues(deck, order)).toEqual([expect.objectContaining({ rule: "unpacked-read-only", level: "note", at: "read#1" })]);
    expect(orderIssues(deck, unpackInOrder(deck, base, "rustle", true))).toEqual([]); // a mutating stack has an order anyway
    expect(nightOrderProblem(deck, order)).toBeNull();
  });
});

describe("validate, do not forbid", () => {
  const deck = ["werewolf", "glamour", "sage", "centaur", "herald", "forger", "rustler", "spooker", "herder", "latecomer", "sentry", "eavesdropper", "biter", "gleaner", "echo"];
  const base = defaultOrder(deck);
  const issue = (order: string[], rule: string) => orderIssues(deck, order).find(i => i.rule === rule);
  it("warns, naming the consequence, when a look is placed before the disguise meant to fool it", () => {
    const order = moveInOrder(base, "read", base.indexOf("glamour") + 1);
    const i = issue(order, "disguise-before-looks")!;
    expect(i).toMatchObject({ level: "warn", at: "glamour", others: ["read"] });
    expect(i.text).toBe("\"Read a card\" would look before \"Cast a glamour\" casts its disguise, so \"Cast a glamour\" could never fool that look.");
    expect(nightOrderProblem(deck, order)).toBeNull(); // a warning never refuses the order
    expect(orderIssues(["werewolf", "glamour", "biter", "sage"], ["pack", "scent", "bite", "glamour", "read"]).filter(x => x.rule === "disguise-before-looks")).toEqual([]); // wolf looks see the truth
  });
  it("warns about every other broken constraint with its own consequence", () => {
    expect(issue(moveInOrder(base, "read", base.length), "looks-before-moves")!.text).toMatch(/"Read a card" would come after "Peek and trade", "Stampede" and "Arrive late": it would see cards that have already been moved/);
    expect(issue(moveInOrder(base, "count", base.indexOf("rustle") + 1), "moves-before-aftermath")!.text).toMatch(/"Count the strays" would come before "Peek and trade"/);
    expect(issue(moveInOrder(base, "lateswap", base.indexOf("rustle") + 1), "moves-before-late")!.text).toMatch(/"Arrive late" is meant to be the last move of the night/);
    expect(issue(moveInOrder(base, "watch", base.indexOf("stampede") + 1), "moves-before-watch")!.text).toMatch(/"Check the watch" would come before "Stampede", and would not notice/);
    expect(issue(moveInOrder(base, "listen", base.indexOf("read") + 1), "night-before-listen")!.text).toMatch(/"Overhear a role" copies only what has already happened: placed before "Read a card"/);
    expect(issue(moveInOrder(base, "bite", base.indexOf("rustle") + 1), "moves-before-bite")!.text).toMatch(/binds to a seat/);
    expect(issue(moveInOrder(base, "forge", base.indexOf("proclaim") + 1), "forge-after-proclaim")!.text).toMatch(/forger sees the proclamations made so far/);
    expect(issue(moveInOrder(base, "pack", base.indexOf("glamour") + 1), "group-first")!.text).toMatch(/"The lone wolf's scent" and "Cast a glamour" would come before "The pack wakes": its performers would act before they know who is with them/);
    for (const r of ORDER_RULES) expect(r.says, r.id).toMatch(/\.$/);
  });
  it("the copy phase comes first and holds only copies; inside it the copies can be reordered", () => {
    expect(base.slice(0, 2)).toEqual(["glean", "echo"]);
    const swapped = ["echo", "glean", ...base.slice(2)];
    expect(nightOrderProblem(deck, swapped)).toBeNull();
    expect(orderIssues(deck, swapped)).toEqual([]); // every copy reads the table as dealt, and copiers do not chain: the order within the phase changes nothing but copiers' placement
    const out = moveInOrder(base, "glean", 5);
    expect(orderIssues(deck, out)[0]).toMatchObject({ rule: "copy-first", level: "block", at: "glean", others: ["pack", "allies", "scent"] });
    expect(nightOrderProblem(deck, out)).toMatch(/cannot be played: "Glean a role" would come after "The pack wakes", "The allies learn the Werewolves" and "The lone wolf's scent"\. Copies are made in the copy phase/);
    const into = moveInOrder(base, "read", 1); // something else moved into the copy phase: the same refusal
    expect(nightOrderProblem(deck, into)).toMatch(/cannot be played/);
    const backwards = ["glean", "echo", ...base.slice(2).reverse()]; // everything else, however odd, is playable
    expect(nightOrderProblem(deck, backwards)).toBeNull();
    expect(orderIssues(deck, backwards).length).toBeGreaterThan(5);
  });
});

describe("the night resolves at once from everyone's rules", () => {
  it("the pack wakes once, together, and each pack card's own action sits at its own place", () => {
    const { s, log } = night(["werewolf", "biter", "sage", "glamour", "centaur", "sentry", "herder"], 4, { 1: { sniff: always(P(2)), bite: { branches: [], otherwise: { kind: "do" } } }, 3: { glamour: { branches: [], otherwise: { kind: "pick", targets: [P(3)], role: "centaur" } } } });
    expect(orderOf(s)).toEqual(["pack", "scent", "glamour", "read", "glance", "count", "watch", "bite"]);
    const pack = log.filter(e => e.step === "pack" && e.ev.kind === "seats");
    expect(pack.map(e => [e.turn, e.seat, e.ev.kind === "seats" && e.ev.seats])).toEqual([[1, 0, [1, 3]], [1, 1, [0, 3]], [1, 3, [0, 1]]]);
    expect(log.filter(e => e.seat === 1).map(e => [e.turn, e.step])).toEqual([[1, "pack"], [1, "pack"], [8, "sniff"], [8, "bite"]]);
    expect(s.bitten).toEqual([{ seat: 2, by: 1 }]);
  });
  it("is a pure function of the deal, the order, the plans and the seed", () => {
    const cards = shuffle(ALL, seededRng(11)).slice(0, 12);
    const a = night(cards, 8, {}, { seed: 5, bind: 9 }), b = night(cards, 8, {}, { seed: 5, bind: 9 });
    expect(JSON.stringify(b.log)).toBe(JSON.stringify(a.log));
    expect(JSON.stringify(night(cards, 8, {}, { seed: 6, bind: 9 }).log)).not.toBe(JSON.stringify(a.log));
    expect(a.log.every(e => e.via === "forced" || e.via === "auto")).toBe(true); // nobody wrote a rule: every decision was random
  });
  it("a step left without a rule is a uniformly random legal decision, marked forced; a rule is followed", () => {
    const { log } = night(["sage", "rustler", "werewolf", "centaur", "herder", "sentry"], 3, { 0: { read: always(P(2)) } });
    expect(log.find(e => e.seat === 0 && e.ev.kind === "look")).toMatchObject({ via: "queued", ev: { slots: [P(2)], roles: ["werewolf"] } });
    expect(log.filter(e => e.seat === 1).every(e => e.via === "forced")).toBe(true);
  });
  it("a target rule draws among the legal targets as the action resolves, avoiding the pack it has just met", () => {
    const rule: StepPlan = { branches: [], otherwise: { kind: "pick", targets: [], random: { avoid: ["known"] } } };
    expect(validDecision(NIGHT_ACTION.bite.steps[0], 0, { players: 5, center: 3 }, rule.otherwise!)).toBeNull();
    expect(validDecision(NIGHT_ACTION.bite.steps[0], 0, { players: 5, center: 3 }, { kind: "pick", targets: [P(1)], random: { avoid: [] } })).toMatch(/leave "targets" empty/);
    for (let seed = 1; seed <= 40; seed++) {
      const { log } = night(["biter", "werewolf", "werewolf", "sage", "werewolf", "centaur", "herder", "sentry"], 5, { 0: { sniff: rule } }, { seed });
      expect(log.find(e => e.seat === 0 && e.step === "sniff")).toMatchObject({ via: "queued", ev: { slots: [P(3)] } }); // the only player outside the pack
    }
    // With nobody left to choose, the avoided targets are used rather than nothing.
    const all = night(["biter", "werewolf", "werewolf", "centaur", "herder", "sentry"], 3, { 0: { sniff: rule } });
    expect(all.log.find(e => e.seat === 0 && e.step === "sniff")).toMatchObject({ ev: { kind: "look" } });
    // "seen": a second look elsewhere. (A test rule on the Cuckoo's egg: not on the player it looked at.)
    for (let seed = 1; seed <= 20; seed++) {
      const { s } = night(["cuckoo", "sage", "centaur", "werewolf", "herder", "sentry"], 3, { 0: { peek: always(P(1)), egg: { branches: [], otherwise: { kind: "pick", targets: [], random: { avoid: ["seen"] } } } } }, { seed });
      expect(s.marks["0"]).toBe(2);
    }
  });
  it("the order in force decides what a look sees, and is recorded in the game", () => {
    const cards = ["sage", "centaur", "spooker", "werewolf", "herder", "chiron", "signet"];
    const plans = { 0: { read: always(P(1)) }, 2: { stampede: always(P(1), P(3), C(0)) } };
    expect(night(cards, 4, plans).log.find(e => e.seat === 0 && e.ev.kind === "look")!.ev).toMatchObject({ roles: ["centaur"] });
    const mine = ["pack", "allies", "scent", "stampede", "read", "glance", "count"];
    const custom = night(cards, 4, plans, { order: mine });
    expect(orderOf(custom.s)).toEqual(mine);
    expect(custom.log.find(e => e.seat === 0 && e.ev.kind === "look")!.ev).toMatchObject({ roles: ["herder"] }); // the stampede came first
    expect(JSON.stringify(night(cards, 4, plans, { order: mine }).log)).toBe(JSON.stringify(custom.log));
  });
  it("the order in force is part of the scenario fingerprint; the default spelled out is not", () => {
    const cards = ["sage", "centaur", "spooker", "werewolf", "herder", "chiron", "signet"];
    const fp = (order?: string[]) => { const n = night(cards, 4, {}, { order, seed: 3 }); return scenarioFingerprint(n.s, n.log, orderOf(n.s).length + 1, 42); };
    expect(fp(defaultOrder(cards))).toBe(fp());
    expect(fp(["pack", "allies", "scent", "stampede", "read", "glance", "count"])).not.toBe(fp());
    expect(fp(["pack", "allies", "scent", "stampede", "read", "glance", "count"])).toBe(fp(["pack", "allies", "scent", "stampede", "read", "glance", "count"]));
  });
});

describe("stacks at run time", () => {
  it("a mutating stack acts one after another in the order fixed at the deal, by its own draw", () => {
    // Three Rustlers each peek and trade with the seat to their left: the result depends on who goes first.
    const cards = ["rustler", "rustler", "rustler", "werewolf", "sage", "centaur", "herder"];
    const plans = Object.fromEntries([0, 1, 2].map(i => [i, { peek: always(P((i + 1) % 4)), trade: { branches: [], otherwise: { kind: "do" as const } } }]));
    const orders = new Set<string>(), results = new Set<string>();
    for (let bind = 1; bind <= 30; bind++) {
      const { s, log } = night(cards, 4, plans, { bind });
      const acted = log.filter(e => e.step === "peek").map(e => e.seat);
      expect(acted).toEqual(s.bind!.rustle.filter(i => i < 4)); // the order is the deal's binding, not the seating
      expect(log.filter(e => e.step === "peek").map(e => e.hidden?.instance)).toEqual([{ n: 1, of: 3 }, { n: 2, of: 3 }, { n: 3, of: 3 }]);
      orders.add(acted.join()); results.add(s.cards.join());
      expect(JSON.stringify(night(cards, 4, plans, { bind }).log)).toBe(JSON.stringify(log)); // deterministic under the seed
    }
    expect(orders.size).toBe(6);
    expect(results.size).toBeGreaterThan(1);
  });
  it("a read-only stack has no order: what each holder is told does not depend on it, and nothing records one", () => {
    const cards = ["sage", "moonsage", "sage", "werewolf", "centaur", "herder", "sentry"];
    const told = (bind: number) => { const { log } = night(cards, 4, {}, { bind, seed: 8, rules: { nightNoise: 40 } }); return [0, 1, 2].map(seat => JSON.stringify(log.filter(e => e.seat === seat).map(e => [e.turn, e.step, e.ev, e.hidden ?? null]))); };
    const first = told(1);
    for (let bind = 2; bind <= 12; bind++) expect(told(bind)).toEqual(first); // forced moves and noise draws included
    expect(night(cards, 4, {}, { bind: 3 }).log.some(e => e.hidden?.instance)).toBe(false);
  });
  it("an unpacked copy acts at its own entry; a card in the centre keeps its entry and acts for nobody", () => {
    const cards = ["rustler", "sage", "werewolf", "rustler", "centaur", "herder"];
    const order = ["pack", "scent", "rustle#2", "read", "glance", "rustle#1", "count"];
    const { s, log } = night(cards, 3, { 0: { peek: always(P(1)), trade: { branches: [], otherwise: { kind: "skip" } } } }, { order, bind: 4 });
    expect(orderOf(s)).toEqual(order);
    const k = s.bind!.rustle.indexOf(0) + 1; // which copy seat 0's card is: fixed at the deal
    expect(log.filter(e => e.seat === 0).map(e => e.turn)).toEqual(k === 1 ? [6, 6] : [3, 3]);
    expect(actorsOf(s, k === 1 ? "rustle#2" : "rustle#1")).toEqual([]); // the other copy lies in the centre
  });
});

describe("the copy phase", () => {
  const live = (cards: string[], players: number, seat: number, step: string, target: Slot, order?: string[]) => {
    const s = dealFixed(cards, players, {}, order);
    const seats: NightSeat[] = s.dealt.map(() => ({ plan: {}, progress: freshProgress(), adoptPlans: {} }));
    seats[seat].plan[step] = always(target);
    // What the server does when a copier sets the rule of its copy step during planning: the copy is made at once.
    const log = advance(s, seat, seats[seat].plan, seats[seat].progress, 1, seededRng(1), { live: step, action: step === "glean" ? "glean" : "echo", at: 0 });
    return { s, seats, log };
  };
  it("a copy is made during planning, against the table as dealt; the copied action then runs right after the original's entry", () => {
    const cards = ["echo", "sage", "werewolf", "rustler", "centaur", "herder", "sentry"];
    const { s, seats, log } = live(cards, 4, 0, "echo", P(1));
    expect(log.map(e => [e.via, e.ev.kind])).toEqual([["live", "look"], ["live", "adopt"]]);
    expect(s.adopted).toEqual({ 0: "sage" });
    expect(seats[0].progress.done).toBe(true);
    seats[0].adoptPlans = { sage: { read: always(P(2)) } };
    const rest = resolveNight(s, seats, streams(2), log);
    expect(rest.filter(e => e.seat === 0).map(e => [e.turn, e.role, e.step, e.via])).toEqual([[4, "sage", "read", "queued"]]); // not copied again; reads in the Sage's entry
    expect(orderOf(s)[3]).toBe("read");
    expect(actorsOf(s, "read")).toEqual([{ seat: 0, as: "sage", n: 2, of: 2 }, { seat: 1, n: 1, of: 2 }]); // a stack that only looks: listed by seat, no order
  });
  it("a copier that became a pack card joins the pack's one awakening, and acts on its own right after the original", () => {
    const cards = ["gleaner", "werewolf", "sage", "glamour", "centaur", "herder"];
    const { s, seats, log } = live(cards, 3, 0, "glean", C(0));
    expect(s.adopted).toEqual({ 0: "glamour" });
    seats[0].adoptPlans = { glamour: { glamour: { branches: [], otherwise: { kind: "pick", targets: [P(0)], role: "sage" } } } };
    const rest = resolveNight(s, seats, streams(2), log);
    expect(rest.filter(e => e.seat === 0).map(e => [e.turn, e.step])).toEqual([[2, "pack"], [2, "pack"], [4, "glamour"]]);
    expect(orderOf(s)).toEqual(["glean", "pack", "scent", "glamour", "read", "glance", "count"]);
    // The pack as dealt does not learn of the copier (it reads the deal); the copier does see the pack.
    expect(rest.find(e => e.seat === 1 && e.ev.kind === "seats")!.ev).toMatchObject({ seats: [] });
  });
  it("several copiers of one card act in the order of their copy entries, after the originals", () => {
    const cards = ["gleaner", "echo", "rustler", "werewolf", "rustler", "centaur", "herder"];
    for (const order of [undefined, ["echo", "glean"]]) {
      const s = dealFixed(cards, 4, {}, order);
      const seats: NightSeat[] = s.dealt.map(() => ({ plan: {}, progress: freshProgress(), adoptPlans: {} }));
      seats[0].plan.glean = always(C(0)); seats[1].plan.echo = always(P(2));
      resolveNight(s, seats, streams(1));
      expect(s.adopted).toEqual({ 0: "rustler", 1: "rustler" });
      const acts = actorsOf(s, "rustle");
      expect(acts.map(a => [a.seat, a.as ?? null, a.of])).toEqual([[2, null, 4], ...(order ? [[1, "rustler", 4], [0, "rustler", 4]] : [[0, "rustler", 4], [1, "rustler", 4]])]);
      expect(acts.map(a => a.n).sort()).toEqual([s.bind!.rustle.indexOf(2) + 1, 3, 4].sort());
    }
  });
  it("copies read the table as dealt, so their results do not depend on the order within the phase", () => {
    const cards = ["gleaner", "echo", "sage", "werewolf", "centaur", "herder"];
    const plans = { 0: { glean: always(C(1)) }, 1: { echo: always(P(2)) } };
    const a = night(cards, 3, plans), b = night(cards, 3, plans, { order: ["echo", "glean"] });
    expect(a.s.adopted).toEqual({ 0: "centaur", 1: "sage" });
    expect(b.s.adopted).toEqual(a.s.adopted);
  });
  it("a copier that copies a copier's card gets no action, only that card's team; two that copy each other likewise", () => {
    const { s, log } = night(["echo", "gleaner", "werewolf", "sage", "herder", "sentry"], 3, { 0: { echo: always(P(1)) }, 1: { glean: always(C(0)) } });
    expect(s.adopted).toEqual({ 0: "gleaner", 1: "sage" }); // no chain: the Echo does not follow what the Gleaner became
    expect(log.filter(e => e.seat === 0).map(e => e.ev.kind)).toEqual(["look", "adopt"]);
    expect(ROLE[heldRoles(s)[0]].team).toBe("centaur");
    const both = night(["echo", "echo", "werewolf", "sage", "herder", "sentry"], 3, { 0: { echo: always(P(1)) }, 1: { echo: always(P(0)) } });
    expect(both.s.adopted).toEqual({ 0: "echo", 1: "echo" });
    expect(both.log.filter(e => e.seat < 2).map(e => e.ev.kind)).toEqual(["look", "adopt", "look", "adopt"]);
  });
  it("a copier that has not chosen when planning ends copies a random card, and its action runs on random decisions", () => {
    const { s, log } = night(["gleaner", "werewolf", "centaur", "sage", "rustler", "herder"], 3, {}, { seed: 4 });
    expect(Object.keys(s.adopted)).toEqual(["0"]);
    expect(log.filter(e => e.seat === 0).every(e => e.via === "forced" || e.via === "auto")).toBe(true);
    expect(log.filter(e => e.seat === 0).length).toBeGreaterThan(2);
  });
});

describe("the personal timeline and instance concealment", () => {
  const cards = ["rustler", "rustler", "sage", "sage", "werewolf", "centaur", "herder", "sentry"];
  const plans = { 0: { peek: always(P(2)), trade: { branches: [], otherwise: { kind: "skip" as const } } }, 1: { peek: always(P(3)), trade: { branches: [], otherwise: { kind: "skip" as const } } }, 2: { read: always(P(4)) }, 3: { read: always(P(4)) } };
  const strip = ({ hidden: _h, ...e }: LogEntry): LogEntry => e;
  const timeline = (n: ReturnType<typeof night>, seat: number, reveal: boolean) => nightTimeline(orderOf(n.s), cards, n.log.filter(e => e.seat === seat), reveal, strip);
  it("places a player's events at the public entries where they happened, and shows nobody else's", () => {
    const n = night(cards, 5, plans, { bind: 2 });
    const t = timeline(n, 2, false);
    expect(t.map(r => [r.position, r.entry, r.count, r.events.length])).toEqual([[1, "pack", 1, 0], [2, "scent", 1, 0], [3, "read", 2, 1], [4, "glance", 1, 0], [5, "rustle", 2, 0], [6, "count", 1, 0], [7, "watch", 1, 0]]);
    expect(t[2].events[0]).toMatchObject({ seat: 2, ev: { kind: "look", roles: ["werewolf"] } });
  });
  it("with the rule off nothing carries a place within a stack; with it on, only a mutating stack does", () => {
    expect(DEFAULT_RULES.revealInstance).toBe(false);
    expect(RULE_DEF.revealInstance.kind).toBe("boolean");
    const n = night(cards, 5, plans, { bind: 2 });
    for (const seat of [0, 1, 2, 3]) {
      const off = timeline(n, seat, false);
      expect(JSON.stringify(off)).not.toMatch(/instance|"n":|"of":/);
      expect(off.flatMap(r => r.events).every(e => !("hidden" in e))).toBe(true);
    }
    const on0 = timeline(n, 0, true), on1 = timeline(n, 1, true);
    expect([on0[4].instance, on1[4].instance].sort((a, b) => a!.n - b!.n)).toEqual([{ n: 1, of: 2 }, { n: 2, of: 2 }]);
    expect(timeline(n, 2, true).some(r => r.instance)).toBe(false); // the Sages: a read-only stack never shows one
    expect(timeline(n, 3, true).some(r => r.instance)).toBe(false);
  });
  it("two holders of a read-only stack see the same timeline, up to their own picks and results", () => {
    const n = night(cards, 5, plans, { bind: 5 });
    const shape = (seat: number) => timeline(n, seat, true).map(r => ({ ...r, events: r.events.map(e => ({ turn: e.turn, role: e.role, step: e.step, via: e.via, kind: e.ev.kind })) }));
    expect(shape(2)).toEqual(shape(3));
  });
  it("when the host has unpacked a stack, each holder sees which of the separate entries was theirs, rule on or off", () => {
    const order = ["pack", "scent", "read", "glance", "rustle#1", "count", "rustle#2", "watch"];
    const n = night(cards, 5, plans, { order, bind: 2 });
    const at = (seat: number) => timeline(n, seat, false).filter(r => r.events.length).map(r => r.entry);
    expect([at(0)[0], at(1)[0]].sort()).toEqual(["rustle#1", "rustle#2"]);
    expect(timeline(n, 0, true).some(r => r.instance)).toBe(false); // nothing left to expand: each entry is one copy
  });
});

describe("the night order through the command registry", () => {
  const deck = ["werewolf", "glamour", "sage", "sage", "centaur", "gleaner", "chiron"];
  const ctx = (over: Partial<CommandContext> = {}): CommandContext => ({ ...HOME_CONTEXT, phase: "lobby", member: true, host: true, players: 4, center: 3, deck, ...over });
  const mine = ["glean", "pack", "scent", "read", "glamour", "glance"];
  it("the host sets, moves, unpacks and resets the order in the lobby; nobody else, and not during a game", () => {
    for (const id of ["setup.setNightOrder", "setup.moveNightAction", "setup.unpackNightAction", "setup.resetNightOrder"]) {
      expect(COMMAND[id]).toMatchObject({ caller: "host", contexts: ["lobby"], runs: "server", perceivable: true });
      expect(availability(COMMAND[id], ctx({ host: false, nightOrder: mine }))).toMatchObject({ ok: false, reason: "Only the host can do this." });
      expect(availability(COMMAND[id], ctx({ phase: "night", nightOrder: mine })).ok).toBe(false);
    }
    expect(availability(COMMAND["setup.setNightOrder"], ctx(), { order: mine })).toEqual({ ok: true }); // a warning does not refuse
    expect(availability(COMMAND["setup.setNightOrder"], ctx(), { order: ["nonsense"] })).toEqual({ ok: true });
    expect(availability(COMMAND["setup.setNightOrder"], ctx({ deck: ["chiron", "signet"] }), { order: [] })).toMatchObject({ ok: false, reason: "No card in the deck acts at night." });
    expect(availability(COMMAND["setup.unpackNightAction"], ctx(), { action: "read", unpack: true })).toEqual({ ok: true });
    expect(availability(COMMAND["setup.unpackNightAction"], ctx(), { action: "pack", unpack: true })).toMatchObject({ ok: false, reason: expect.stringMatching(/not a group action/) });
    expect(availability(COMMAND["setup.unpackNightAction"], ctx(), { action: "glance", unpack: true })).toMatchObject({ ok: false });
    expect(availability(COMMAND["setup.moveNightAction"], ctx({ nightOrder: ["glean", "pack", "scent", "glamour", "read#1", "read#2", "glance"] }), { action: "read#2", position: 7 })).toEqual({ ok: true });
  });
  it("refuses only an order the engine cannot run, saying why", () => {
    const refused = availability(COMMAND["setup.setNightOrder"], ctx(), { order: ["pack", "glean", "scent", "glamour", "read", "glance"] });
    expect(!refused.ok && refused.reason).toMatch(/cannot be played: "Glean a role" would come after "The pack wakes"/);
    expect(availability(COMMAND["setup.moveNightAction"], ctx(), { action: "glean", position: 2 })).toMatchObject({ ok: false });
    expect(availability(COMMAND["setup.moveNightAction"], ctx(), { action: "read", position: 2 })).toEqual({ ok: true });
    expect(availability(COMMAND["setup.moveNightAction"], ctx(), { action: "bite", position: 1 })).toMatchObject({ ok: false, reason: expect.stringMatching(/no entry "bite"/) });
  });
  it("reset is offered only when the order was changed; the game cannot start in an order that cannot be played", () => {
    expect(availability(COMMAND["setup.resetNightOrder"], ctx())).toMatchObject({ ok: false, reason: "The night already runs in the default order." });
    expect(availability(COMMAND["setup.resetNightOrder"], ctx({ nightOrder: mine }))).toEqual({ ok: true });
    expect(availability(COMMAND["game.start"], ctx({ nightOrder: mine }))).toEqual({ ok: true });
    expect(availability(COMMAND["game.start"], ctx({ nightOrder: ["read", "glean", "pack", "scent", "glamour", "glance"] }))).toMatchObject({ ok: false, reason: expect.stringMatching(/night order cannot be played/) });
  });
  it("the night is planned with rules: plan, clear and ready commands, valid at night only, none of them perceivable", () => {
    for (const id of ["night.planStep", "night.clearStep", "night.ready"]) expect(COMMAND[id]).toMatchObject({ caller: "seated", contexts: ["night"], perceivable: false });
    const at = (over: Partial<CommandContext>) => ({ ...HOME_CONTEXT, phase: "night" as const, member: true, seated: true, players: 4, center: 3, deck, ...over });
    expect(availability(COMMAND["night.ready"], at({}), { ready: true })).toEqual({ ok: true });
    // A copier writes rules "as" the card it copied only once it has copied.
    expect(availability(COMMAND["night.planStep"], at({ openSteps: ["glean"] }), { step: "read", as: "sage", plan: {} })).toMatchObject({ ok: false, reason: expect.stringMatching(/Make your copy first/) });
    expect(availability(COMMAND["night.planStep"], at({ adoptOpen: ["sage"] }), { step: "read", as: "sage", plan: {} })).toEqual({ ok: true });
    expect(COMMAND["setup.setTimer"].params.safeParse({ timer: "turn", seconds: 5 }).success).toBe(false); // there are no turns
  });
  it("a character may still perform several actions at separate places: a later one placed first waits for the earlier", () => {
    const twice: RoleDef = { id: "testtwice", name: "Test Twice", team: "centaur", tags: [], max: 12, card: "", library: "extended", blurb: "", rules: "", night: ["read", "watch"] };
    twice.steps = twice.night!.flatMap(a => NIGHT_ACTION[a].steps);
    ROLES.push(twice); ROLE.testtwice = twice;
    try {
      expect(turnsOf("testtwice")).toEqual(["read", "watch"]);
      const cards = ["testtwice", "werewolf", "spooker", "centaur", "chiron", "signet"], plans = { 0: { read: always(P(1)) } };
      expect(night(cards, 3, plans).log.filter(e => e.seat === 0).map(e => [e.turn, e.step])).toEqual([[4, "read"], [7, "watch"]]);
      expect(night(cards, 3, plans, { order: ["pack", "allies", "scent", "watch", "glance", "stampede", "read"] }).log.filter(e => e.seat === 0).map(e => [e.turn, e.step])).toEqual([[7, "read"], [7, "watch"]]);
      const s = dealFixed(cards, 3), seats: NightSeat[] = s.dealt.map(() => ({ plan: {}, progress: freshProgress() }));
      expect(runTurn(s, "read", seats, 3, seededRng(1), [], { force: true }).filter(e => e.seat === 0).map(e => e.step)).toEqual(["read"]);
      expect(seats[0].progress).toMatchObject({ step: 1, done: false });
    } finally { ROLES.pop(); delete ROLE.testtwice; }
  });
});
