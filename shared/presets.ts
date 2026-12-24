/**
 * Presets: a named snapshot of everything a host configures before a game (the deck in its order, the centre, the
 * timers, every rule setting, and any setting added later, such as a custom night-action order).
 *
 * The configuration is captured GENERICALLY: `snapshotConfig` copies the room's whole settings object, so a setting
 * added to the room later is in every preset saved after it, with no change here. Only what is named in
 * `NOT_IN_PRESET` is left out: a play-test scenario (a fixed deal, seeds) belongs to one table, not to a configuration.
 *
 * This file holds the format, its text forms (a compact code and JSON), the validation of text that comes from
 * outside (always untrusted), the version migrations, and the built-in presets. Loading a configuration into a room
 * is in shared/presetLoad.ts, because it validates through the command registry. Nothing here imports Convex or React.
 */
import { CENTER_DEFAULT, MORE_DECKS, RESEARCH_DECKS, recommendedDeck, type RoleId } from "./roles";
import { DEFAULT_RULES, rulesOf, type Rules } from "./settings";

/** A room's configuration: its settings object, minus what is not part of a preset. Plain JSON. */
export type Config = Record<string, unknown>;
export interface Preset {
  /** The format version it was written in (`PRESET_VERSION` at the time). */
  v: number;
  name: string;
  config: Config;
}

/** The current format. Raise it, and add a step to `MIGRATIONS`, when a stored setting changes its name or meaning. */
export const PRESET_VERSION = 1;
/** Room settings that never go into a preset: play-test scenarios (`setup.fixDeal`: fixed seating, cards and seeds). */
export const NOT_IN_PRESET: readonly string[] = ["fixedDeal"];
/**
 * The setting that holds a custom night-action order (an ordered list of night-action ids, with stacks for duplicate
 * cards). It is an ordinary setting and needs no handling here; the name is used only to SAY that a preset has one.
 */
export const NIGHT_ORDER_KEY = "nightOrder";
/** Sizes: a preset's name, its configuration as JSON, how many one owner may keep, and the longest text accepted on import. */
export const PRESET_LIMITS = { name: 40, bytes: 8000, perOwner: 30, text: 16000, depth: 6, key: 64 } as const;
/** How a preset's compact code begins. */
export const CODE_PREFIX = "cwp.";

/** The settings of a new room. A preset that lacks a setting takes its value from here. */
export function defaultSettings(players = 3): Config {
  return { deck: recommendedDeck(Math.max(3, players)), centerCount: CENTER_DEFAULT, duskSeconds: 60, daySeconds: 300, voteSeconds: 20, rules: { ...DEFAULT_RULES } };
}

const isPlain = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

/**
 * The whole configuration of a room, from its settings object: every key (so a future setting is carried without a
 * change here), with what a stored room may leave implicit made explicit (a missing timer, rules left at their
 * defaults), so the preset keeps meaning the same if a default changes later.
 */
export function snapshotConfig(settings: Record<string, unknown>): Config {
  const full: Config = { ...defaultSettings(), ...clone(settings) };
  const stored = isPlain(settings.rules) ? settings.rules : {};
  full.rules = { ...clone(stored), ...rulesOf(stored) };
  for (const k of NOT_IN_PRESET) delete full[k];
  for (const k of Object.keys(full)) if (full[k] === undefined || full[k] === null) delete full[k];
  return full;
}

/** JSON with sorted keys: one text per configuration, for comparing ("modified since loaded") and measuring. */
export function canonical(x: unknown): string {
  if (Array.isArray(x)) return `[${x.map(canonical).join(",")}]`;
  if (isPlain(x)) return `{${Object.keys(x).filter(k => x[k] !== undefined).sort().map(k => `${JSON.stringify(k)}:${canonical(x[k])}`).join(",")}}`;
  return JSON.stringify(x ?? null);
}
export const sameConfig = (a: Config, b: Config) => canonical(a) === canonical(b);
const bytes = (s: string) => new TextEncoder().encode(s).length;
export const configBytes = (config: Config) => bytes(canonical(config));

/** Whether a configuration carries a custom night-action order. */
export const hasNightOrder = (config: Config) => Array.isArray(config[NIGHT_ORDER_KEY]) && (config[NIGHT_ORDER_KEY] as unknown[]).length > 0;

/** What a list shows about a preset without opening it. */
export interface PresetSummary { cards: number; centre: number | null; players: number | null; rulesChanged: number; nightOrder: boolean }
export function summarize(config: Config): PresetSummary {
  const cards = Array.isArray(config.deck) ? config.deck.length : 0;
  const centre = typeof config.centerCount === "number" ? config.centerCount : null;
  const rules = isPlain(config.rules) ? config.rules : {};
  return {
    cards, centre, players: Array.isArray(config.deck) ? cards - (centre ?? CENTER_DEFAULT) : null,
    rulesChanged: Object.keys(DEFAULT_RULES).filter(k => k in rules && rules[k] !== DEFAULT_RULES[k as keyof Rules]).length,
    nightOrder: hasNightOrder(config),
  };
}

/** A name as stored: one line, no control characters, at most `PRESET_LIMITS.name` characters; "" if nothing is left. */
/** Control and line-separator characters, which a one-line name never holds. */
const UNPRINTABLE = /[\p{Cc}\p{Zl}\p{Zp}]/gu;
export const cleanName = (raw: unknown) => (typeof raw === "string" ? raw.replace(UNPRINTABLE, " ").replace(/\s+/g, " ").trim().slice(0, PRESET_LIMITS.name).trim() : "");
/** `name`, or `name 2`, `name 3`… if it is taken (names are compared without case). */
export function freeName(name: string, taken: string[]): string {
  const has = (n: string) => taken.some(t => t.toLowerCase() === n.toLowerCase());
  if (!has(name)) return name;
  for (let i = 2; ; i++) {
    const tail = ` ${i}`, n = `${name.slice(0, PRESET_LIMITS.name - tail.length).trim()}${tail}`;
    if (!has(n)) return n;
  }
}

// ── versions ──

/**
 * One step per past version: `MIGRATIONS[n]` turns a version-n configuration into version n + 1 (a renamed setting, a
 * changed unit). A setting that was merely ADDED needs no step: a preset without it takes the default when loaded.
 * A removed role or setting needs none either: loading skips it and says so.
 */
export const MIGRATIONS: Record<number, (config: Config) => Config> = {};

/** Brings a preset up to the current format. One written by a NEWER version is left as it is: loading skips what this version does not know. */
export function migrate(preset: Preset, migrations: Record<number, (config: Config) => Config> = MIGRATIONS, target: number = PRESET_VERSION): Preset {
  let { v, config } = preset;
  while (v < target) { config = migrations[v]?.(clone(config)) ?? config; v++; }
  return { ...preset, v, config };
}

// ── text: a compact code, or JSON ──

const b64url = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)));

/** A preset as indented JSON, for reading and editing by hand. */
export const presetJson = (p: Preset) => JSON.stringify({ v: p.v, name: p.name, config: p.config }, null, 2);
/** A preset as one unbroken code (`cwp.` and URL-safe base64 of its JSON): survives chat apps that mangle quotes and line breaks. */
export const presetCode = (p: Preset) => CODE_PREFIX + b64url(JSON.stringify({ v: p.v, name: p.name, config: p.config }));

export type Parsed = { ok: true; preset: Preset; /** Written by a newer version of the game than this one. */ newer: boolean } | { ok: false; problem: string };
const bad = (problem: string): Parsed => ({ ok: false, problem });
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/** Why a value is not acceptable JSON for a configuration (too deep, a hostile or oversized key), or null. */
function jsonProblem(x: unknown, depth: number): string | null {
  if (x === null || typeof x === "boolean" || typeof x === "string") return null;
  if (typeof x === "number") return Number.isFinite(x) ? null : "It holds a number that is not finite.";
  if (typeof x !== "object") return "It holds something that is not JSON.";
  if (depth >= PRESET_LIMITS.depth) return "It is nested too deeply.";
  if (Array.isArray(x)) { for (const y of x) { const p = jsonProblem(y, depth + 1); if (p) return p; } return null; }
  for (const [k, y] of Object.entries(x)) {
    if (FORBIDDEN_KEYS.has(k) || k.length > PRESET_LIMITS.key || !k.length) return "It holds a key that is not allowed.";
    const p = jsonProblem(y, depth + 1);
    if (p) return p;
  }
  return null;
}

/**
 * Checks something that claims to be a preset. Everything from outside goes through here (pasted text, an assistant's
 * argument): the result is plain JSON of bounded size and depth with a clean name. It says nothing about whether the
 * roles and settings inside exist: that is decided when it is LOADED, where what is unknown is skipped and reported.
 */
export function checkPreset(raw: unknown): Parsed {
  if (!isPlain(raw)) return bad("That is not a preset: it should be an object with \"v\", \"name\" and \"config\".");
  const v = raw.v;
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 1_000_000) return bad("That is not a preset: its version (\"v\") is missing or not a whole number.");
  if (!isPlain(raw.config)) return bad("That is not a preset: its \"config\" is missing.");
  const problem = jsonProblem(raw.config, 0);
  if (problem) return bad(`That preset cannot be used. ${problem}`);
  const config = clone(raw.config);
  if (configBytes(config) > PRESET_LIMITS.bytes) return bad(`That preset is too large (a configuration may take ${PRESET_LIMITS.bytes} bytes).`);
  return { ok: true, preset: migrate({ v, name: cleanName(raw.name) || "Imported preset", config }), newer: v > PRESET_VERSION };
}

/** Reads a preset from pasted text: its code or its JSON. Untrusted input. */
export function parsePreset(text: unknown): Parsed {
  if (typeof text !== "string" || !text.trim()) return bad("Paste a preset's code or its JSON.");
  let t = text.trim();
  if (t.length > PRESET_LIMITS.text) return bad("That text is too long to be a preset.");
  if (t.startsWith(CODE_PREFIX)) {
    const body = t.slice(CODE_PREFIX.length).replace(/\s+/g, "").replace(/=+$/, "");
    if (!/^[A-Za-z0-9_+/-]+$/.test(body)) return bad("That code is damaged: it has characters a preset code never holds.");
    try { t = unb64url(body); } catch { return bad("That code is damaged: copy the whole of it and paste again."); }
  }
  let raw: unknown;
  try { raw = JSON.parse(t); } catch { return bad(t.startsWith("{") ? "That JSON is damaged: copy the whole of it and paste again." : `That is not a preset: a code begins with "${CODE_PREFIX}" and JSON with "{".`); }
  return checkPreset(raw);
}

// ── built-in presets ──

export const BUILT_IN_PREFIX = "builtin:";
/** The built-in that follows the table: the research deck for the nearest size, adapted to this many players and centre cards. */
export const RECOMMENDED_ID = `${BUILT_IN_PREFIX}recommended`;
export const isBuiltIn = (id: string) => id.startsWith(BUILT_IN_PREFIX);

export interface BuiltIn {
  id: string;
  name: string;
  /** The table size it was researched for. */
  players: number;
  about: string;
  /**
   * The deck, the centre and every rule. A built-in holds no timers: loading one leaves the table's timers (and any
   * other setting it does not name) as they are, where a saved preset replaces the whole configuration.
   */
  config: Config;
}

/**
 * The rule settings the research recommends with each deck (docs/research/overnight-summary.md, "Proposed rule and
 * default changes"): the usual rules, and at 6 and 8 players "Blood Price counts the condemned".
 */
const RESEARCH_RULES: Record<number, Partial<Rules>> = { 5: {}, 6: { bloodPriceCondemned: true }, 7: {}, 8: { bloodPriceCondemned: true } };
const RESEARCH_NAMES: Record<number, [slug: string, name: string, about: string]> = {
  5: ["two-foal-pale-pyre", "Two-Foal Pale Pyre", "Three teams at five: a Werewolf, a Pale Foal that passes for one of the two Foals, a Phoenix and its Lure. The most even five-player deck in testing."],
  6: ["pyre-six", "Pyre Six", "Three teams at six, with a Moonsage to contest the Sage and a Pickpocket to move cards."],
  7: ["pyre-seven", "Pyre Seven", "Three teams at seven, with an Ember-Carrier and a Pickpocket. Replaced Shadow Court, which the Centaurs won every time in testing."],
  8: ["pyre-eight", "Pyre Eight", "Three teams at eight, with an Ember-Carrier, a Hollow Sage and an Echo. The best candidate; not yet tested as it stands."],
};
const researchRules = (n: number): Rules => ({ ...DEFAULT_RULES, ...RESEARCH_RULES[n] });

/** In order of size. A size can have several; the first is the one "Use the recommended setup" loads. */
export const BUILT_IN: BuiltIn[] = Object.keys(RESEARCH_DECKS).map(Number).sort((a, b) => a - b).flatMap(n => [
  { players: n, slug: RESEARCH_NAMES[n][0], name: RESEARCH_NAMES[n][1], about: RESEARCH_NAMES[n][2], deck: RESEARCH_DECKS[n] },
  ...MORE_DECKS.filter(d => d.players === n),
].map(d => ({ id: BUILT_IN_PREFIX + d.slug, name: d.name, players: n, about: d.about, config: { deck: [...d.deck], centerCount: CENTER_DEFAULT, rules: researchRules(n) } })));

/** The recommended setup for a table as it is: the built-in for its size if there is one, else the nearest, adapted. */
export function recommendedFor(players: number, center: number = CENTER_DEFAULT): BuiltIn {
  const n = Math.min(8, Math.max(5, players));
  const base = BUILT_IN.find(b => b.players === n)!;
  const exact = players === n && center === CENTER_DEFAULT;
  return {
    id: RECOMMENDED_ID, players,
    name: exact ? base.name : `${base.name}, adapted`,
    about: exact ? base.about : `${base.name}, trimmed or topped up for ${players} player${players === 1 ? "" : "s"} and ${center} centre cards.`,
    config: { deck: exact ? [...(base.config.deck as RoleId[])] : recommendedDeck(Math.max(1, players), center), centerCount: center, rules: researchRules(n) },
  };
}
/** A built-in by id, for a table of this shape; undefined if there is none. */
export const builtIn = (id: string, players: number, center: number): BuiltIn | undefined => (id === RECOMMENDED_ID ? recommendedFor(players, center) : BUILT_IN.find(b => b.id === id));
