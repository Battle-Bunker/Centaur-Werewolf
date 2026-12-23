/**
 * Loading a configuration into a room: the tolerant half of presets.
 *
 * Every value a preset holds is checked exactly as the same change made by hand would be: a card through
 * `setup.addRole`, the centre through `setup.setCenter`, a timer through `setup.setTimer`, a rule through
 * `setup.setRule` (the registry's schema, then its availability check). What fails is skipped and reported, so a
 * preset saved before a card or rule was retired, or shared from a table of another kind, still loads.
 *
 * A setting with no entry in `FIELDS` (one added after this was written, such as a custom night-action order) takes
 * the generic path: it is copied if the caller's `accepts` says the room's settings can hold that value (on the
 * server: the database schema, convex/presets.ts), otherwise skipped and reported. A setting that wants more than a
 * check of its shape adds one line to `FIELDS` naming the command that sets it.
 */
import { availability, COMMAND, type CommandContext, type CommandId } from "./commands";
import { withRequired } from "./mustDeal";
import { NOT_IN_PRESET, snapshotConfig, type Config } from "./presets";
import { ROLE, roleName } from "./roles";
import { RULE_DEF, type RuleId } from "./settings";

export interface Loaded {
  /** The configuration to store: `base` with every acceptable value of the preset over it. */
  config: Config;
  /** What the preset held that was left out, each with its reason, for the person loading it. */
  dropped: string[];
}
export interface LoadOptions {
  /** What a setting the preset does not name becomes: a new room's settings (a saved preset), or the room's own (a built-in). */
  base: Config;
  /** The host's command context in the lobby: the validation is the one their own clicks would get. */
  ctx: CommandContext;
  /** Whether the room's settings can hold this value under this key, for a setting with no entry in `FIELDS`. */
  accepts(key: string, value: unknown): boolean;
}

const isPlain = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const quoted = (x: unknown) => JSON.stringify(typeof x === "string" ? x.slice(0, 40) : x)?.slice(0, 60) ?? "?";

/** Why the manual command would refuse these arguments now, or null: the registry's schema, then its availability. */
function refusal(id: CommandId, args: Record<string, unknown>, ctx: CommandContext): string | null {
  const cmd = COMMAND[id];
  const parsed = cmd.params.safeParse(args);
  if (!parsed.success) return "not a valid value";
  const can = availability(cmd, ctx, parsed.data as Record<string, unknown>);
  return can.ok ? null : can.reason;
}

type Field = (value: unknown, out: Config, ctx: CommandContext, dropped: string[]) => void;
const timer = (name: "dusk" | "day" | "vote"): Field => (value, out, ctx, dropped) => {
  const why = refusal("setup.setTimer", { timer: name, seconds: value }, ctx);
  if (why) dropped.push(`the ${name} timer of ${quoted(value)} seconds (${why.replace(/\.$/, "")})`);
  else out[`${name}Seconds`] = value;
};

/** The settings that have a command of their own: each value is validated by that command. */
const FIELDS: Record<string, Field> = {
  deck: (value, out, ctx, dropped) => {
    if (!Array.isArray(value)) { dropped.push("the deck (not a list of cards)"); return; }
    const deck: string[] = [], gone = new Map<string, number>(), extra = new Map<string, number>();
    for (const id of value) {
      const role = typeof id === "string" ? ROLE[id] : undefined;
      if (!role) gone.set(quoted(id), (gone.get(quoted(id)) ?? 0) + 1);
      else if (refusal("setup.addRole", { role: id }, { ...ctx, deck })) extra.set(role.id, (extra.get(role.id) ?? 0) + 1);
      else deck.push(role.id);
    }
    for (const [id, n] of gone) dropped.push(`the card ${id}${n > 1 ? ` (×${n})` : ""}: no longer in the game`);
    for (const [id, n] of extra) dropped.push(`${n} ${roleName(id)} card${n > 1 ? "s" : ""}: a deck holds at most ${ROLE[id].max}`);
    out.deck = deck;
  },
  centerCount: (value, out, ctx, dropped) => {
    if (refusal("setup.setCenter", { count: value }, ctx)) dropped.push(`${quoted(value)} centre cards (not a number of centre cards this game allows)`);
    else out.centerCount = value;
  },
  duskSeconds: timer("dusk"), daySeconds: timer("day"), voteSeconds: timer("vote"),
  // A preset from before the night resolved at once holds the length of a night turn: there is none now. Left out, silently.
  turnSeconds: () => {},
  // The night order: checked as `setup.setNightOrder` would check it, against the deck this preset loads.
  nightOrder: (value, out, ctx, dropped) => {
    const deck = Array.isArray(out.deck) ? (out.deck as string[]) : ctx.deck;
    const why = refusal("setup.setNightOrder", { order: value }, { ...ctx, deck });
    if (why) dropped.push(`the night order (${why.replace(/\.$/, "")})`);
    else out.nightOrder = value;
  },
  // The required cards, team by team. A role the loaded deck lacks counts for nothing (shared/mustDeal.ts): left out, silently.
  mustDeal: (value, out, ctx, dropped) => {
    if (!isPlain(value)) { dropped.push("the required cards (not a set of roles for each team)"); return; }
    const deck = Array.isArray(out.deck) ? (out.deck as string[]) : ctx.deck;
    let must: Record<string, string[]> | undefined;
    for (const [team, set] of Object.entries(value)) {
      const roles = Array.isArray(set) ? set.filter(id => typeof id !== "string" || !ROLE[id] || deck.includes(id)) : set;
      const why = refusal("setup.setMustDeal", { team, roles }, { ...ctx, deck });
      if (why) dropped.push(`the required cards of ${quoted(team)} (${why.replace(/\.$/, "")})`);
      else must = withRequired(must, team, roles as string[]);
    }
    if (must) out.mustDeal = must; else delete out.mustDeal;
  },
  rules: (value, out, ctx, dropped) => {
    if (!isPlain(value)) { dropped.push("the rules (not a set of rule settings)"); return; }
    const rules = { ...(isPlain(out.rules) ? out.rules : {}) };
    for (const [rule, v] of Object.entries(value)) {
      const def = RULE_DEF[rule as RuleId];
      if (!def) dropped.push(`the rule ${quoted(rule)}: no longer in the game`);
      else if (refusal("setup.setRule", { rule, value: v }, ctx)) dropped.push(`${def.title} set to ${quoted(v)}: not a value it takes now (left at ${quoted(rules[rule])})`);
      else rules[rule] = v;
    }
    out.rules = rules;
  },
};

/** Applies a preset's configuration over `base`, tolerantly. Pure: the caller stores the result. */
export function loadConfig(config: Config, { base, ctx, accepts }: LoadOptions): Loaded {
  const out = snapshotConfig(base), dropped: string[] = [];
  for (const [key, value] of Object.entries(config)) {
    if (NOT_IN_PRESET.includes(key)) dropped.push(`${quoted(key)}: a play-test scenario is not part of a preset`);
    else if (FIELDS[key]) FIELDS[key](value, out, ctx, dropped);
    else if (accepts(key, value)) out[key] = value;
    else dropped.push(`the setting ${quoted(key)}: not one this version of the game has, or not a value it takes`);
  }
  return { config: out, dropped };
}

/** One sentence for the person who loaded it. */
export const loadNotice = (name: string, dropped: string[]) => (dropped.length ? `Loaded “${name}”, leaving out ${dropped.length === 1 ? "one thing" : `${dropped.length} things`}: ${dropped.join("; ")}.` : `Loaded “${name}”.`);
