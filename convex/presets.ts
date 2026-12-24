/**
 * Saved presets (shared/presets.ts): stored here, each belonging to its owner. Every change comes through the
 * dispatcher (convex/commands.ts calls the functions below from the `preset.*` handlers); the app reads its list with
 * the `list` query. Nothing else reads or writes the `presets` table.
 */
import { ConvexError, v, type GenericValidator } from "convex/values";
import { query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { mutation } from "./recorded";
import type { Doc } from "./_generated/dataModel";
import { deckProblem } from "../shared/engine";
import { loadConfig, loadNotice } from "../shared/presetLoad";
import {
  BUILT_IN, builtIn, canonical, cleanName, configBytes, defaultSettings, freeName, isBuiltIn, migrate, NOT_IN_PRESET, parsePreset, presetCode, presetJson,
  PRESET_LIMITS, PRESET_VERSION, RECOMMENDED_ID, recommendedFor, snapshotConfig, summarize, hasNightOrder, type Config, type Preset,
} from "../shared/presets";
import { CENTER_DEFAULT, type RoleId } from "../shared/roles";
import { rulesOf } from "../shared/settings";
import { SIGNED_OUT, userOf } from "./identity";
import schema from "./schema";
import { contextOf, loadScope, type Scope } from "./scope";

const fail = (message: string): never => { throw new ConvexError(message); };

/**
 * WHO OWNS A PRESET. The one place that decides it: every read and write of the `presets` table goes through this key.
 * A person is the signed-in account their seat belongs to (`players.user`, convex/identity.ts), so their presets follow
 * them to every table and every browser; a bot has none and owns nothing. An assistant acts as the player it was
 * connected for, so it sees that player's presets.
 *
 * Presets saved before sign-in were keyed by the browser's secret token (`browser:<token>`): `claimLegacy` below moves
 * them to the person, once per browser.
 */
/** The seats the next deal fills: everyone in the room except members sitting out (convex/commands.ts game.start). */
const seating = (players: Doc<"players">[]) => players.filter(p => !p.sitOut).length;
export const ownerKey = (me: Doc<"players"> | null): string | null => me?.user ?? null;
/** How a preset saved before sign-in was keyed: by the secret token its browser held. */
export const legacyOwnerKey = (token: string) => `browser:${token}`;

/** May this owner read, change or delete this preset? Only its owner may; a missing preset and another person's answer alike. */
export const ownedBy = (preset: { owner: string } | null | undefined, owner: string | null): boolean => !!preset && owner !== null && preset.owner === owner;
const NOT_YOURS = "That is not one of your presets.";

const library = (ctx: QueryCtx, owner: string | null) => (owner === null ? Promise.resolve([]) : ctx.db.query("presets").withIndex("owner", q => q.eq("owner", owner)).collect());
async function ownBy(ctx: QueryCtx, owner: string | null, id: string): Promise<Doc<"presets">> {
  const key = ctx.db.normalizeId("presets", id);
  const row = key && (await ctx.db.get(key));
  if (!row || !ownedBy(row, owner)) return fail(NOT_YOURS);
  return row;
}
const own = (ctx: QueryCtx, s: Scope, id: string) => ownBy(ctx, ownerKey(s.me), id);
const asPreset = (row: Doc<"presets">): Preset => migrate({ v: row.version, name: row.name, config: row.config as Config });
const nameOf = (raw: string) => cleanName(raw) || fail("A preset needs a name.");
const clash = (rows: Doc<"presets">[], name: string, except?: string) => rows.some(r => r._id !== except && r.name.toLowerCase() === name.toLowerCase());

// ── what the room's settings can hold: read from the schema, so a setting added there is loadable with no change here ──

type AnyValidator = GenericValidator & { kind: string; isOptional: "optional" | "required"; fields?: Record<string, AnyValidator>; element?: AnyValidator; members?: AnyValidator[]; value?: unknown };
const SETTINGS = (schema.tables.rooms.validator as unknown as AnyValidator).fields!.settings.fields!;
const isPlain = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
/** Whether a JSON value fits a Convex validator. Document ids never fit: a preset is portable, an id is not. */
export function fits(val: AnyValidator, x: unknown): boolean {
  switch (val.kind) {
    case "any": return true;
    case "string": return typeof x === "string";
    case "float64": return typeof x === "number" && Number.isFinite(x);
    case "boolean": return typeof x === "boolean";
    case "null": return x === null;
    case "literal": return x === val.value;
    case "array": return Array.isArray(x) && x.every(y => fits(val.element!, y));
    case "union": return val.members!.some(m => fits(m, x));
    case "record": return isPlain(x) && Object.values(x).every(y => fits(val.value as AnyValidator, y));
    case "object": return isPlain(x) && Object.keys(x).every(k => k in val.fields!) && Object.entries(val.fields!).every(([k, f]) => (x[k] === undefined ? f.isOptional === "optional" : fits(f, x[k])));
    default: return false;
  }
}
/** Whether the room's settings can hold `value` under `key`: the generic test for a setting presets know nothing about. */
export const settingAccepts = (key: string, value: unknown) => !NOT_IN_PRESET.includes(key) && key in SETTINGS && fits(SETTINGS[key], value);

// ── reading ──

const row = (id: string, name: string, config: Config) => ({ id, name, summary: summarize(config) });
/** What the room says about where its setup came from. Everyone at the table sees it. */
export function loadedFrom(room: Doc<"rooms">, me: Doc<"players"> | null) {
  const p = room.preset;
  if (!p) return null;
  const config = snapshotConfig(room.settings);
  const mine = p.source === "mine" && p.by === ownerKey(me);
  return { name: p.name, source: p.source, builtIn: p.source === "builtin", id: p.source === "builtin" || mine ? (p.ref ?? null) : null, mine, modified: canonical(config) !== p.loaded, nightOrder: hasNightOrder(config) };
}
export async function listFor(ctx: QueryCtx, s: Scope) {
  const mine = (await library(ctx, ownerKey(s.me))).sort((a, b) => a.name.localeCompare(b.name));
  const rec = recommendedFor(seating(s.players), s.room.settings.centerCount);
  return {
    mine: mine.map(r => ({ ...row(r._id, r.name, r.config as Config), updatedAt: r.updatedAt })),
    builtIn: [{ ...row(rec.id, rec.name, rec.config), about: rec.about, forPlayers: rec.players, recommended: true }, ...BUILT_IN.map(b => ({ ...row(b.id, b.name, b.config), about: b.about, forPlayers: b.players, recommended: b.players === rec.players && b.name !== rec.name && rec.name !== `${b.name}, adapted` && s.room.settings.centerCount === b.config.centerCount }))],
    loaded: loadedFrom(s.room, s.me),
    limit: PRESET_LIMITS.perOwner,
  };
}
/** The app's list of presets: the signed-in caller's own and the built-in ones. The caller is found as `rooms.view` finds them. */
export const list = query({
  args: { code: v.string(), token: v.optional(v.string()) },
  handler: async (ctx, { code, token }) => {
    const user = await userOf(ctx, token);
    if (!user) throw new ConvexError(SIGNED_OUT);
    const scope = await loadScope(ctx, { user: user.id }, code);
    return scope?.me ? listFor(ctx, scope) : null;
  },
});

/**
 * The one-off move of presets saved before sign-in. A browser that still holds its old secret token sends it once it
 * is signed in; the token is something only that browser had, so holding it proves the presets were made there. Every
 * `browser:<legacy>` row becomes the signed-in person's (a name they already use gets a number), and the app then
 * forgets the token. Calling it again, or with a token that owns nothing, changes nothing.
 */
export const claimLegacy = mutation({
  args: { legacy: v.string(), token: v.optional(v.string()) },
  handler: async (ctx, { legacy, token }) => {
    const user = await userOf(ctx, token);
    if (!user) throw new ConvexError(SIGNED_OUT);
    if (legacy.length < 16) return { claimed: 0 };
    const old = await library(ctx, legacyOwnerKey(legacy));
    const names = (await library(ctx, user.id)).map(r => r.name);
    for (const r of old) {
      const name = freeName(r.name, names);
      names.push(name);
      await ctx.db.patch(r._id, { owner: user.id, name });
    }
    return { claimed: old.length };
  },
});

/** A preset by id, for this owner (at this table, which "builtin:recommended" follows): a built-in, or one of their own. */
async function findBy(ctx: QueryCtx, owner: string | null, table: { players: number; center: number } | null, id: string): Promise<{ preset: Preset; source: "builtin" | "mine"; ref: string }> {
  if (isBuiltIn(id)) {
    if (!table && id === RECOMMENDED_ID) return fail("The recommended setup follows a table: give a grant to one, or name a built-in for a size.");
    const b = builtIn(id, table?.players ?? 5, table?.center ?? CENTER_DEFAULT) ?? fail("There is no such built-in preset.");
    return { preset: { v: PRESET_VERSION, name: b.name, config: b.config }, source: "builtin", ref: id };
  }
  const r = await ownBy(ctx, owner, id);
  return { preset: asPreset(r), source: "mine", ref: r._id };
}
const find = (ctx: QueryCtx, s: Scope, id: string) => findBy(ctx, ownerKey(s.me), { players: seating(s.players), center: s.room.settings.centerCount }, id);

export async function exportPreset(ctx: QueryCtx, s: Scope, id: string | undefined) {
  const preset = id === undefined ? { v: PRESET_VERSION, name: s.room.preset?.name ?? `Room ${s.room.code}`, config: snapshotConfig(s.room.settings) } : (await find(ctx, s, id)).preset;
  return { name: preset.name, code: presetCode(preset), json: presetJson(preset) };
}

// ── loading into a room ──

const stamp = (settings: Doc<"rooms">["settings"], name: string, source: "builtin" | "mine" | "import", ref: string | undefined, by: string | null) =>
  ({ name, source, ...(ref ? { ref } : {}), ...(by ? { by } : {}), loaded: canonical(snapshotConfig(settings)) });

/**
 * Replaces the room's setup with a preset's, tolerantly (shared/presetLoad.ts). The dispatcher has already checked
 * that the caller is the host and the room is in the lobby; each value inside is checked here as its own command would be.
 */
async function loadInto(ctx: MutationCtx, s: Scope, preset: Preset, source: "builtin" | "mine" | "import", ref: string | undefined, newer = false) {
  const { room, players } = s;
  // A built-in names the deck, the centre and the rules, and leaves the rest of the table as it is; a saved preset is a
  // whole configuration, so what it lacks takes a new room's value.
  const base = source === "builtin" ? room.settings : defaultSettings(seating(players));
  const { config, dropped } = loadConfig(preset.config, { base, ctx: contextOf(s), accepts: settingAccepts });
  // The play-test scenario stays with the table, whatever is loaded.
  const kept = Object.fromEntries(NOT_IN_PRESET.filter(k => k in room.settings).map(k => [k, (room.settings as Record<string, unknown>)[k]]));
  const settings = { ...config, ...kept } as Doc<"rooms">["settings"];
  await ctx.db.patch(room._id, { settings, preset: stamp(settings, preset.name, source, ref, ownerKey(s.me)) });
  const notes = newer ? ["It was saved by a newer version of the game: what this version does not know was left out."] : [];
  return {
    loaded: preset.name, dropped, notes, notice: [loadNotice(preset.name, dropped), ...notes].join(" "),
    /** What to fix before the game can start (usually: the deck does not fit this many players), or null. */
    deckProblem: deckProblem(settings.deck as RoleId[], seating(players), settings.centerCount, rulesOf(settings.rules), settings.mustDeal),
  };
}

export async function load(ctx: MutationCtx, s: Scope, a: { preset?: string; text?: string }) {
  if (a.text !== undefined) {
    const parsed = parsePreset(a.text);
    if (!parsed.ok) return fail(parsed.problem);
    return loadInto(ctx, s, parsed.preset, "import", undefined, parsed.newer);
  }
  const { preset, source, ref } = await find(ctx, s, a.preset!);
  return loadInto(ctx, s, preset, source, ref, preset.v > PRESET_VERSION);
}
export const loadRecommended = (ctx: MutationCtx, s: Scope) => load(ctx, s, { preset: recommendedFor(seating(s.players), s.room.settings.centerCount).id });

// ── the owner's library ──

async function insert(ctx: MutationCtx, owner: string, rows: Doc<"presets">[], preset: Preset) {
  if (rows.length >= PRESET_LIMITS.perOwner) return fail(`You have ${rows.length} presets, the most one person can keep. Delete one first.`);
  if (configBytes(preset.config) > PRESET_LIMITS.bytes) return fail("That setup is too large to save as a preset.");
  return ctx.db.insert("presets", { owner, name: preset.name, version: preset.v, config: preset.config, updatedAt: Date.now() });
}
const ownerOf = (s: Scope) => ownerKey(s.me) ?? fail("Presets belong to a person: a bot keeps none.");

export async function save(ctx: MutationCtx, s: Scope, a: { name: string; replace?: string }) {
  const owner = ownerOf(s), rows = await library(ctx, owner), name = nameOf(a.name);
  const config = snapshotConfig(s.room.settings);
  const target = a.replace === undefined ? null : await own(ctx, s, a.replace);
  if (clash(rows, name, target?._id)) return fail(`You already have a preset named “${name}”. Save over it, or choose another name.`);
  let id = target?._id;
  if (target) await ctx.db.patch(target._id, { name, version: PRESET_VERSION, config, updatedAt: Date.now() });
  else id = await insert(ctx, owner, rows, { v: PRESET_VERSION, name, config });
  // The table now matches what its host just saved: say so. Another player's private save changes nothing for the table.
  if (s.room.host === s.me!._id && s.room.phase === "lobby") await ctx.db.patch(s.room._id, { preset: stamp(s.room.settings, name, "mine", id, owner) });
  return { id, name, replaced: !!target };
}

export async function rename(ctx: MutationCtx, s: Scope, a: { preset: string; name: string }) {
  const r = await renameFor(ctx, ownerKey(s.me), a);
  if (s.room.preset?.ref === r.id) await ctx.db.patch(s.room._id, { preset: { ...s.room.preset, name: r.name } });
  return r;
}
export const duplicate = (ctx: MutationCtx, s: Scope, a: { preset: string; name?: string }) => duplicateFor(ctx, ownerOf(s), { players: seating(s.players), center: s.room.settings.centerCount }, a);
export const remove = (ctx: MutationCtx, s: Scope, a: { preset: string }) => removeFor(ctx, ownerKey(s.me), a);
export const importText = (ctx: MutationCtx, s: Scope, a: { text: string; name?: string }) => importFor(ctx, ownerOf(s), a);

// ── the same, for an owner outside any room (an assistant acting for an account: convex/mcp.ts) ──

export async function renameFor(ctx: MutationCtx, owner: string | null, a: { preset: string; name: string }) {
  const target = await ownBy(ctx, owner, a.preset), name = nameOf(a.name);
  if (clash(await library(ctx, target.owner), name, target._id)) return fail(`You already have a preset named “${name}”.`);
  await ctx.db.patch(target._id, { name, updatedAt: Date.now() });
  return { id: target._id, name };
}

export async function duplicateFor(ctx: MutationCtx, owner: string, table: { players: number; center: number } | null, a: { preset: string; name?: string }) {
  const rows = await library(ctx, owner);
  const { preset } = await findBy(ctx, owner, table, a.preset);
  const name = freeName(a.name === undefined ? cleanName(`${preset.name.slice(0, PRESET_LIMITS.name - 5)} copy`) : nameOf(a.name), rows.map(r => r.name));
  return { id: await insert(ctx, owner, rows, { ...preset, name }), name };
}

export async function removeFor(ctx: MutationCtx, owner: string | null, a: { preset: string }) {
  const target = await ownBy(ctx, owner, a.preset);
  await ctx.db.delete(target._id);
  return { deleted: target.name };
}

export async function importFor(ctx: MutationCtx, owner: string, a: { text: string; name?: string }) {
  const rows = await library(ctx, owner);
  const parsed = parsePreset(a.text);
  if (!parsed.ok) return fail(parsed.problem);
  const name = freeName(a.name === undefined ? parsed.preset.name : nameOf(a.name), rows.map(r => r.name));
  return { id: await insert(ctx, owner, rows, { ...parsed.preset, name }), name, summary: summarize(parsed.preset.config), newer: parsed.newer };
}

/** An account's presets without a table: its own, and the built-ins for their sizes (no table-specific recommendation). */
export async function listForOwner(ctx: QueryCtx, owner: string) {
  const mine = (await library(ctx, owner)).sort((a, b) => a.name.localeCompare(b.name));
  return {
    mine: mine.map(r => ({ ...row(r._id, r.name, r.config as Config), updatedAt: r.updatedAt })),
    builtIn: BUILT_IN.map(b => ({ ...row(b.id, b.name, b.config), about: b.about, forPlayers: b.players, recommended: false })),
    limit: PRESET_LIMITS.perOwner,
  };
}
export async function exportForOwner(ctx: QueryCtx, owner: string, id: string | undefined) {
  if (id === undefined) return fail("Name a preset (an id from preset_list). Without a grant there is no table to export.");
  const { preset } = await findBy(ctx, owner, null, id);
  return { name: preset.name, code: presetCode(preset), json: presetJson(preset) };
}
