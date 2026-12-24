import { describe, expect, it } from "vitest";
import { COMMAND, HOME_CONTEXT, mcpAccess, toolDefinitions, type CommandContext } from "./commands";
import { deckProblem } from "./engine";
import { loadConfig, loadNotice } from "./presetLoad";
import {
  BUILT_IN, builtIn, canonical, checkPreset, cleanName, CODE_PREFIX, defaultSettings, freeName, hasNightOrder, migrate, NIGHT_ORDER_KEY, parsePreset, presetCode, presetJson,
  PRESET_LIMITS, PRESET_VERSION, RECOMMENDED_ID, recommendedFor, sameConfig, snapshotConfig, summarize, type Config, type Preset,
} from "./presets";
import { MORE_DECKS, RESEARCH_DECKS, recommendedDeck, ROLE } from "./roles";
import { DEFAULT_RULES, rulesOf } from "./settings";

/** A room's settings as the database holds them: rules partial, a play-test scenario beside them. */
const ROOM = {
  deck: ["werewolf", "sage", "werewolf", "centaur", "rustler", "sentry", "phoenix", "lure"], centerCount: 4, duskSeconds: 15, daySeconds: 240, voteSeconds: 30,
  rules: { nightNoise: 15, bloodPrice: false, chatDuringVote: true, eliminationVotes: 3 },
  fixedDeal: { seed: 7, nightSeed: 9, cards: ["werewolf"] },
};
const host: CommandContext = { ...HOME_CONTEXT, phase: "lobby", member: true, host: true, players: 5 };
/** The room's settings can hold exactly these extra keys (as the database schema would say). */
const accepts = (known: Record<string, (v: unknown) => boolean> = {}) => (key: string, value: unknown) => !!known[key]?.(value);
const load = (config: Config, over: Partial<Parameters<typeof loadConfig>[1]> = {}) => loadConfig(config, { base: defaultSettings(5), ctx: host, accepts: accepts(), ...over });

describe("a preset is the whole configuration", () => {
  it("captures every setting, in order, with what was implicit made explicit, and no play-test scenario", () => {
    const c = snapshotConfig(ROOM);
    expect(c.deck).toEqual(ROOM.deck); // the roster and its order
    expect(c).toMatchObject({ centerCount: 4, duskSeconds: 15, daySeconds: 240, voteSeconds: 30 });
    expect(c.rules).toEqual(rulesOf(ROOM.rules)); // every rule, not only the changed ones
    expect((c.rules as Record<string, unknown>).nightNoise).toBe(15);
    expect("fixedDeal" in c).toBe(false);
    expect(JSON.stringify(c)).not.toMatch(/seed/i);
  });
  it("fills in what an older room left out", () => {
    const { voteSeconds: _v, rules: _r, ...old } = ROOM;
    const c = snapshotConfig(old);
    expect(c.voteSeconds).toBe(20);
    expect(c.rules).toEqual(DEFAULT_RULES);
  });
  it("carries a setting it has never heard of, untouched (a future custom night order)", () => {
    const order = ["dusk", ["werewolf", "werewolf"], "sage", "rustler"];
    const c = snapshotConfig({ ...ROOM, [NIGHT_ORDER_KEY]: order, somethingNew: { depth: [1, 2, { a: true }] } });
    expect(c[NIGHT_ORDER_KEY]).toEqual(order);
    expect(c.somethingNew).toEqual({ depth: [1, 2, { a: true }] });
    expect(hasNightOrder(c)).toBe(true);
    expect(hasNightOrder(snapshotConfig(ROOM))).toBe(false);
  });
  it("does not alias the room's own objects", () => {
    const c = snapshotConfig(ROOM);
    (c.deck as string[]).push("centaur");
    expect(ROOM.deck).toHaveLength(8);
  });
  it("summarises without opening", () => {
    expect(summarize(snapshotConfig(ROOM))).toEqual({ cards: 8, centre: 4, players: 4, rulesChanged: 4, nightOrder: false });
  });
});

describe("round trip", () => {
  it("a setup saved with a rule since removed still loads, and says what it left out", () => {
    const r = load({ ...snapshotConfig(ROOM), rules: { ...DEFAULT_RULES, bloodPrice: false, openingStatements: true, openingSeconds: 90 } });
    expect((r.config.rules as Record<string, unknown>).bloodPrice).toBe(false);
    expect("openingStatements" in (r.config.rules as object)).toBe(false);
    expect(r.dropped.join(" ")).toContain("openingStatements");
  });
  const preset: Preset = { v: PRESET_VERSION, name: "Friday night", config: snapshotConfig({ ...ROOM, [NIGHT_ORDER_KEY]: ["brood", "lure", "pack", "scent", "glance", "read", "rustle", "watch"], futureFlag: "é ✓" }) };
  for (const [form, text] of [["code", presetCode(preset)], ["JSON", presetJson(preset)]] as const) {
    it(`through its ${form} and back, an unknown future setting included`, () => {
      const back = parsePreset(text);
      expect(back).toMatchObject({ ok: true, newer: false });
      if (!back.ok) return;
      expect(back.preset.name).toBe("Friday night");
      expect(sameConfig(back.preset.config, preset.config)).toBe(true);
      expect(back.preset.config[NIGHT_ORDER_KEY]).toEqual(["brood", "lure", "pack", "scent", "glance", "read", "rustle", "watch"]);
      expect(back.preset.config.futureFlag).toBe("é ✓");
    });
  }
  it("the code is one unbroken token", () => {
    expect(presetCode(preset)).toMatch(/^cwp\.[A-Za-z0-9_-]+$/);
    expect(parsePreset(`  ${presetCode(preset).replace(/(.{40})/g, "$1\n")}  `).ok).toBe(true); // wrapped by a chat app
  });
  it("saved, loaded into a room and saved again is the same configuration, future setting and all", () => {
    const known = accepts({ [NIGHT_ORDER_KEY]: Array.isArray, futureFlag: v => typeof v === "string" });
    const { config, dropped } = load(preset.config, { accepts: known });
    expect(dropped).toEqual([]);
    expect(sameConfig(snapshotConfig(config), preset.config)).toBe(true);
    expect(config.deck).toEqual(ROOM.deck);
  });
  it("canonical text ignores key order and nothing else", () => {
    expect(canonical({ b: 1, a: [2, 1] })).toBe(canonical({ a: [2, 1], b: 1 }));
    expect(canonical({ a: [1, 2] })).not.toBe(canonical({ a: [2, 1] }));
  });
});

describe("versions", () => {
  it("runs each step from the preset's version to the current one, in order", () => {
    const steps = {
      1: (c: Config) => { const { noise, ...rest } = c; return { ...rest, rules: { nightNoise: noise } }; }, // a setting moved
      2: (c: Config) => ({ ...c, turnSeconds: (c.turnMs as number) / 1000, turnMs: undefined }), // a unit changed
    };
    const out = migrate({ v: 1, name: "old", config: { noise: 20, turnMs: 9000 } }, steps, 3);
    expect(out.v).toBe(3);
    expect(out.config.rules).toEqual({ nightNoise: 20 });
    expect(out.config.turnSeconds).toBe(9);
    expect(migrate({ v: 2, name: "mid", config: { turnMs: 5000 } }, steps, 3).config.turnSeconds).toBe(5);
  });
  it("leaves a current preset alone, and a newer one as it is (flagged when parsed)", () => {
    const p = { v: PRESET_VERSION, name: "now", config: { centerCount: 3 } };
    expect(migrate(p)).toEqual(p);
    const newer = parsePreset(JSON.stringify({ v: PRESET_VERSION + 3, name: "from the future", config: { centerCount: 5, brandNew: 1 } }));
    expect(newer).toMatchObject({ ok: true, newer: true });
    if (newer.ok) expect(load(newer.preset.config).dropped.join()).toMatch(/brandNew/);
  });
  it("an old preset without a setting takes today's default for it", () => {
    const { config, dropped } = load({ deck: ["werewolf", "centaur"], rules: { bloodPrice: false } });
    expect(dropped).toEqual([]);
    expect(config).toMatchObject({ centerCount: 3, duskSeconds: 60, daySeconds: 300, voteSeconds: 20 });
    expect("turnSeconds" in config).toBe(false); // the night has no turns any more
    expect(config.rules).toEqual({ ...DEFAULT_RULES, bloodPrice: false });
  });
});

describe("tolerant load", () => {
  it("skips retired cards and rules, and says which", () => {
    const { config, dropped } = load({ deck: ["werewolf", "sagittarius", "sage", "sagittarius", "augur"], rules: { nightNoise: 40, moonTax: true, census: "everything" }, centerCount: 5 });
    expect(config.deck).toEqual(["werewolf", "sage"]);
    expect(config.centerCount).toBe(5);
    expect(config.rules).toEqual({ ...DEFAULT_RULES, nightNoise: 40 });
    expect(dropped).toHaveLength(4);
    expect(dropped.join("\n")).toMatch(/"sagittarius" \(×2\): no longer in the game/);
    expect(dropped.join("\n")).toMatch(/"augur": no longer in the game/);
    expect(dropped.join("\n")).toMatch(/rule "moonTax": no longer in the game/);
    expect(dropped.join("\n")).toMatch(/Den Census set to "everything"/);
    expect(loadNotice("Old", dropped)).toMatch(/^Loaded “Old”, leaving out 4 things: /);
    expect(loadNotice("New", [])).toBe("Loaded “New”.");
  });
  it("checks each value as the manual command would", () => {
    const max = ROLE.phoenix.max;
    const { config, dropped } = load({ deck: Array(max + 2).fill("phoenix"), centerCount: 9, duskSeconds: 2, turnSeconds: "fast", daySeconds: 999999, rules: { nightNoise: 250, eliminationVotes: 2.5, bloodPrice: "yes" } });
    expect((config.deck as string[]).length).toBe(max); // setup.addRole's cap
    expect(config).toMatchObject({ centerCount: 3, duskSeconds: 60, daySeconds: 300 }); // refused: defaults stand
    expect(config.rules).toEqual(DEFAULT_RULES);
    expect(dropped).toHaveLength(7); // the length of a night turn, from an older preset, is left out without a word
    expect(dropped.join("\n")).toMatch(/dusk timer of 2 seconds \(Between 10 and 600 seconds\)/);
  });
  it("lets a play-test table keep its one-second planning, as setup.setTimer does; an old preset's turn timer is dropped", () => {
    const fast = load({ duskSeconds: 1, turnSeconds: 1 }, { ctx: { ...host, playtest: true } });
    expect(fast).toMatchObject({ config: { duskSeconds: 1 }, dropped: [] });
    expect("turnSeconds" in fast.config).toBe(false);
    expect(load({ duskSeconds: 1 }).dropped).toHaveLength(1);
  });
  it("skips a setting the room cannot hold, and a value of the wrong shape for one it can", () => {
    const known = accepts({ futureList: v => Array.isArray(v) });
    expect(load({ futureList: ["sage"] }, { accepts: known })).toMatchObject({ config: { futureList: ["sage"] }, dropped: [] });
    expect(load({ futureList: "sage first" }, { accepts: known }).dropped).toHaveLength(1);
    expect(load({ futureList: ["sage"] }).dropped.join()).toMatch(/setting "futureList"/);
  });
  it("checks a night order as setup.setNightOrder would: entries kept, a wrong shape or an unplayable order left out", () => {
    const deck = ["werewolf", "sage", "sage", "gleaner", "centaur", "sentry"];
    expect(load({ deck, [NIGHT_ORDER_KEY]: ["glean", "pack", "scent", "glance", "read#2", "watch", "read#1"] })).toMatchObject({ config: { [NIGHT_ORDER_KEY]: ["glean", "pack", "scent", "glance", "read#2", "watch", "read#1"] }, dropped: [] });
    expect(load({ deck, [NIGHT_ORDER_KEY]: "sage first" }).dropped.join()).toMatch(/the night order/);
    expect(load({ deck, [NIGHT_ORDER_KEY]: ["sage", ["werewolf", "werewolf"]] }).dropped.join()).toMatch(/the night order/);
    const late = load({ deck, [NIGHT_ORDER_KEY]: ["pack", "glean", "scent", "read", "glance", "watch"] });
    expect(late.dropped.join()).toMatch(/the night order \(The night order cannot be played/);
    expect(NIGHT_ORDER_KEY in late.config).toBe(false);
  });
  it("never loads a play-test scenario, even if one is smuggled in", () => {
    const { config, dropped } = load({ fixedDeal: { seed: 1, cards: ["werewolf"] } }, { accepts: () => true });
    expect("fixedDeal" in config).toBe(false);
    expect(dropped.join()).toMatch(/play-test scenario is not part of a preset/);
  });
  it("loads a deck that does not fit the table, and leaves the existing guidance to say so", () => {
    const eight = BUILT_IN.find(b => b.players === 8)!;
    const { config, dropped } = load(eight.config);
    expect(dropped).toEqual([]);
    expect(config.deck).toEqual(RESEARCH_DECKS[8]);
    expect(deckProblem(config.deck as string[], 5, config.centerCount as number, rulesOf(config.rules as Record<string, unknown>))).toMatch(/The deck needs 8 cards/);
  });
  it("garbage where the deck or the rules should be drops them, not the load", () => {
    const { config, dropped } = load({ deck: "all of them", rules: [1, 2], centerCount: 4 });
    expect(config.centerCount).toBe(4);
    expect(dropped).toHaveLength(2);
  });
});

describe("imported text is untrusted", () => {
  const good = { v: 1, name: "ok", config: { centerCount: 3 } };
  const problem = (text: unknown) => { const p = parsePreset(text); return p.ok ? null : p.problem; };
  it("refuses what is not a preset, with a reason", () => {
    expect(problem("")).toMatch(/Paste a preset/);
    expect(problem(42)).toMatch(/Paste a preset/);
    expect(problem("hello there")).toMatch(/not a preset/);
    expect(problem("{\"v\":1,")).toMatch(/JSON is damaged/);
    expect(problem("[1,2,3]")).toMatch(/not a preset/);
    expect(problem("null")).toMatch(/not a preset/);
    expect(problem(JSON.stringify({ name: "x", config: {} }))).toMatch(/version/);
    expect(problem(JSON.stringify({ v: "1", name: "x", config: {} }))).toMatch(/version/);
    expect(problem(JSON.stringify({ v: 1.5, name: "x", config: {} }))).toMatch(/version/);
    expect(problem(JSON.stringify({ v: 1, name: "x", config: [] }))).toMatch(/config/);
    expect(problem(`${CODE_PREFIX}!!!not base64!!!`)).toMatch(/damaged/);
    expect(problem(`${CODE_PREFIX}${btoa("not json")}`)).toMatch(/not a preset/);
    expect(problem(`${CODE_PREFIX}${btoa(String.fromCharCode(0xff, 0xfe, 0xfd))}`)).toMatch(/damaged/); // not UTF-8
  });
  it("bounds size, depth and keys", () => {
    expect(problem("x".repeat(PRESET_LIMITS.text + 1))).toMatch(/too long/);
    expect(problem(JSON.stringify({ ...good, config: { deck: Array(900).fill("werewolf") } }))).toMatch(/too large/);
    let deep: unknown = 1;
    for (let i = 0; i < PRESET_LIMITS.depth + 2; i++) deep = { a: deep };
    expect(problem(JSON.stringify({ ...good, config: { deep } }))).toMatch(/nested too deeply/);
    expect(problem(`{"v":1,"name":"x","config":{"__proto__":{"polluted":true}}}`)).toMatch(/key that is not allowed/);
    expect(problem(`{"v":1,"name":"x","config":{"rules":{"constructor":1}}}`)).toMatch(/key that is not allowed/);
    expect(problem(JSON.stringify({ ...good, config: { ["k".repeat(PRESET_LIMITS.key + 1)]: 1 } }))).toMatch(/key that is not allowed/);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it("cleans the name and ignores anything beside v, name and config", () => {
    const p = parsePreset(JSON.stringify({ v: 1, name: `  <b>Fri\n\tday</b>\u0000  ${"x".repeat(80)}`, config: { centerCount: 4 }, owner: "someone else", id: "abc", loaded: true }));
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(Object.keys(p.preset).sort()).toEqual(["config", "name", "v"]);
    expect(p.preset.name).toHaveLength(PRESET_LIMITS.name);
    expect(p.preset.name).toMatch(/^<b>Fri day<\/b> x+$/); // one line; markup is only ever text here
    expect(parsePreset(JSON.stringify({ v: 1, name: 7, config: {} }))).toMatchObject({ ok: true, preset: { name: "Imported preset" } });
  });
  it("accepts unknown content, which the load then filters", () => {
    const p = checkPreset({ v: 1, name: "x", config: { deck: ["nobody"], weird: { a: [null, 1.5, "s"] } } });
    expect(p.ok).toBe(true);
    if (p.ok) expect(load(p.preset.config).dropped).toHaveLength(2);
  });
  it("names", () => {
    expect(cleanName("  a   b  ")).toBe("a b");
    expect(cleanName(undefined)).toBe("");
    expect(freeName("Deck", ["deck", "Deck 2"])).toBe("Deck 3");
    expect(freeName("x".repeat(PRESET_LIMITS.name), ["x".repeat(PRESET_LIMITS.name)]).length).toBeLessThanOrEqual(PRESET_LIMITS.name);
  });
});

describe("built-in presets", () => {
  it("are the research decks with their recommended rules, and no timers", () => {
    expect(BUILT_IN.map(b => [b.players, b.name])).toEqual([[5, "Two-Foal Pale Pyre"], [6, "Pyre Six"], [6, "Assayer Six"], [7, "Pyre Seven"], [8, "Pyre Eight"]]);
    for (const b of BUILT_IN) {
      expect(b.config.deck).toEqual(MORE_DECKS.find(d => d.name === b.name)?.deck ?? RESEARCH_DECKS[b.players]);
      expect(Object.keys(b.config).sort()).toEqual(["centerCount", "deck", "rules"]);
      expect(deckProblem(b.config.deck as string[], b.players, 3, b.config.rules as never)).toBeNull();
      expect(checkPreset({ v: PRESET_VERSION, name: b.name, config: b.config }).ok).toBe(true);
    }
    expect((builtIn("builtin:pyre-six", 6, 3)!.config.rules as Record<string, unknown>).bloodPriceCondemned).toBe(true);
    expect(builtIn("builtin:two-foal-pale-pyre", 5, 3)!.config.rules).toEqual(DEFAULT_RULES);
    expect(builtIn("builtin:nope", 5, 3)).toBeUndefined();
  });
  it("loading one resets the rules and leaves the table's timers alone", () => {
    const room = snapshotConfig(ROOM);
    const { config, dropped } = load(builtIn("builtin:pyre-seven", 7, 3)!.config, { base: room });
    expect(dropped).toEqual([]);
    expect(config).toMatchObject({ deck: RESEARCH_DECKS[7], centerCount: 3, duskSeconds: 15, daySeconds: 240, voteSeconds: 30 });
    expect(config.rules).toEqual(DEFAULT_RULES);
  });
  it("the recommended one follows the table: the research deck at its size, the old recommended deck elsewhere", () => {
    expect(recommendedFor(6, 3)).toMatchObject({ id: RECOMMENDED_ID, name: "Pyre Six", config: { deck: RESEARCH_DECKS[6], centerCount: 3 } });
    for (const [players, center] of [[3, 3], [4, 5], [6, 4], [9, 3], [12, 6]]) {
      const r = recommendedFor(players, center);
      expect(r.name).toMatch(/, adapted$/);
      expect(r.config.deck).toEqual(recommendedDeck(players, center));
      expect(r.config.centerCount).toBe(center);
      expect(deckProblem(r.config.deck as string[], players, center, r.config.rules as never)).toBeNull();
    }
  });
});

describe("the registry", () => {
  const ids = ["preset.list", "preset.load", "preset.export", "preset.save", "preset.rename", "preset.duplicate", "preset.delete", "preset.import"];
  it("has every preset command, none perceivable but the load", () => {
    for (const id of ids) expect(COMMAND[id], id).toBeDefined();
    expect(ids.filter(id => COMMAND[id].perceivable)).toEqual(["preset.load"]);
  });
  it("gives an assistant the presets by account permission: reading, changing, and (with a host grant) loading into a table", () => {
    const tools = (scopes: Parameters<typeof toolDefinitions>[0]) => toolDefinitions(scopes).map(t => t.name).filter(n => n.startsWith("preset_")).sort();
    expect(tools(["presets:read"])).toEqual(["preset_export", "preset_list"]);
    expect(tools(["presets:write"])).toEqual(["preset_delete", "preset_duplicate", "preset_import", "preset_rename"]);
    expect(tools(["grants:request"])).toEqual(["preset_export", "preset_list", "preset_load"]);
    expect(tools(["grants:request", "presets:read", "presets:write"])).toEqual(["preset_delete", "preset_duplicate", "preset_export", "preset_import", "preset_list", "preset_load", "preset_rename", "preset_save"]);
    expect(mcpAccess("preset_load")).toMatchObject({ kind: "room", permission: "host" });
    expect(mcpAccess("preset_save")).toMatchObject({ kind: "room", permission: "view", scope: "presets:write" });
    expect(mcpAccess("preset_rename")).toMatchObject({ kind: "tool", tool: { scope: "presets:write" } });
  });
});
