/** The search flags of the game database, turned into one SQL condition on `games g` (docs/gym/GAMEDB.md). */
import { ROLE } from "../../shared/roles.ts";
import { roleId } from "./load.ts";

const lit = (s: string) => `'${s.replace(/'/g, "''")}'`;
const TEAMS = ["centaur", "werewolf", "pyre"];

/** "Pale Foal", "Foal:2" (at least two), "@wolf" (any card that counts as a Werewolf), "@pyre" (any card of a team). */
function term(t: string, col: string, teamCol?: string): { cond: string; min: number } {
  const m = /^(.*?)(?::(\d+))?$/.exec(t.trim())!, name = m[1].trim(), min = Number(m[2] ?? 1);
  if (name.startsWith("@")) {
    const k = name.slice(1).toLowerCase();
    if (k === "wolf") return { cond: `${col} IN (SELECT name FROM roles WHERE wolf = 1)`, min };
    if (TEAMS.includes(k)) return { cond: teamCol ? `${teamCol} = ${lit(k)}` : `${col} IN (SELECT name FROM roles WHERE team = ${lit(k)})`, min };
    throw new Error(`Unknown group ${name}: use @wolf, @centaur, @werewolf or @pyre.`);
  }
  const id = roleId(name); if (!id) throw new Error(`Unknown role "${name}".`);
  return { cond: `${col} = ${lit(ROLE[id].name)}`, min };
}
const PLACES: Record<string, { from: string; col: string; team?: string }> = {
  dealt: { from: "seats x WHERE x.game = g.id", col: "x.dealt" },
  held: { from: "seats x WHERE x.game = g.id", col: "x.plays", team: "x.team" },
  fell: { from: "seats x WHERE x.game = g.id AND x.fell = 1", col: "x.plays", team: "x.team" },
  centre: { from: "centre x WHERE x.game = g.id", col: "x.dealt" },
};
const TABLES: Record<string, string> = { seat: "seats", event: "events", message: "messages", turn: "turns", claim: "claims", action: "actions" };
/** Flags that stand alone; every other flag takes a value. */
export const SWITCHES = new Set(["current", "flipped", "invalid", "count", "json", "show", "random", "no-notes", "rebuild", "app"]);
const LISTS = ["dealt", "held", "fell", "centre", "deck"];

export type Flags = [string, string][];
export function parseFlags(argv: string[]): { flags: Flags; args: string[] } {
  const flags: Flags = [], args: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (!argv[i].startsWith("--")) { args.push(argv[i]); continue; }
    const k = argv[i].slice(2);
    if (SWITCHES.has(k)) flags.push([k, ""]);
    else { if (argv[i + 1] === undefined) throw new Error(`--${k} needs a value.`); flags.push([k, argv[++i]]); }
  }
  return { flags, args };
}

export function where(flags: Flags): string {
  const out: string[] = flags.some(([k]) => k === "invalid") ? [] : ["g.valid = 1"];
  for (const [flag, v] of flags) {
    const not = flag.startsWith("no-"), k = not ? flag.slice(3) : flag, neg = (s: string) => out.push(not ? `NOT (${s})` : s);
    if (LISTS.includes(k)) {
      // --dealt A,B needs both; --no-dealt A,B needs neither.
      for (const t of v.split(",").filter(s => s.trim())) {
        if (k === "deck") { const x = term(t, "value"); neg(`(SELECT count(*) FROM json_each('["' || replace(g.deck, ', ', '","') || '"]') WHERE ${x.cond}) >= ${x.min}`); continue; }
        const p = PLACES[k], x = term(t, p.col, p.team); neg(`(SELECT count(*) FROM ${p.from} AND ${x.cond}) >= ${x.min}`);
      }
    } else if (TABLES[k]) neg(`EXISTS (SELECT 1 FROM ${TABLES[k]} x WHERE x.game = g.id AND (${v}))`);
    else if (k === "said") neg(`EXISTS (SELECT 1 FROM messages x WHERE x.game = g.id AND x.text REGEXP ${lit(v)})`);
    else if (k === "thought") neg(`EXISTS (SELECT 1 FROM turns x WHERE x.game = g.id AND x.notes REGEXP ${lit(v)})`);
    else if (k === "won") neg(v === "nobody" ? "g.winner = 'nobody'" : TEAMS.includes(v) ? `g.${v}_won = 1` : (() => { throw new Error(`--won ${v}: use centaur, werewolf, pyre or nobody.`); })());
    else if (["roster", "campaign", "epoch", "source", "session", "talk"].includes(k)) neg(`g.${k} IN (${v.split(",").map(s => lit(s.trim())).join(", ")})`);
    else if (k === "players") neg(`g.players IN (${v.split(",").map(Number).join(", ")})`);
    else if (k === "where") neg(`(${v})`);
    else if (k === "current") out.push("g.current = 1");
    else if (k === "flipped") out.push("g.night_key IN (SELECT night_key FROM nights WHERE flipped)");
    else if (k === "replays") out.push(`g.night_key IN (SELECT night_key FROM nights WHERE replays >= ${Number(v)})`);
    else if (!SWITCHES.has(k) && !["limit", "by", "db"].includes(k)) throw new Error(`Unknown flag --${flag}.`);
  }
  return out.join(" AND ") || "1";
}
