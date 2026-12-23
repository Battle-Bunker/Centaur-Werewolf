/**
 * The game database: every recorded game in one SQLite file, to find games by what happened in them.
 *
 *   npx tsx sim/gamedb/cli.ts sync                                   load games recorded since the last sync
 *   npx tsx sim/gamedb/cli.ts sync --app                             and fetch the games people played in the app
 *   npx tsx sim/gamedb/cli.ts find --dealt "Pale Foal" --no-dealt @wolf --won centaur --current
 *   npx tsx sim/gamedb/cli.ts show <game id>                         the whole game: truth, night, talk, private notes
 *   npx tsx sim/gamedb/cli.ts sql "SELECT ..."                       anything else
 *   npx tsx sim/gamedb/cli.ts schema                                 tables and columns
 *
 * Every flag, and what each column means: docs/gym/GAMEDB.md. The file is $GYM_HOME/games.db; searches use a local copy.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdtempSync, readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ROLES } from "../../shared/roles.ts";
import { HOME, isCurrent, REPO, roster } from "../gym/epoch.ts";
import { canon, readLedger } from "../gym/joint.ts";
import { exported, pull } from "./app.ts";
import { aiGame, appGames, ledgerGame, SCHEMA, type Ledger, type Row, type Rows } from "./load.ts";
import { parseFlags, where, type Flags } from "./query.ts";

const { flags, args } = parseFlags(process.argv.slice(2)), [cmd = "help", ...rest] = args;
const get = (k: string) => flags.find(([f]) => f === k)?.[1], has = (k: string) => flags.some(([f]) => f === k);
const SHARED = get("db") ?? join(HOME, "games.db");

function open(file: string): DatabaseSync {
  const db = new DatabaseSync(file), res = new Map<string, RegExp>();
  db.function("regexp", { deterministic: true }, (p, s) => { if (s === null) return 0; let r = res.get(String(p)); if (!r) res.set(String(p), r = new RegExp(String(p), "i")); return Number(r.test(String(s))); });
  return db;
}
/** The shared file sits on a network mount, so searches run on a copy, made again only when the shared one changed. */
function local(): string {
  if (!existsSync(SHARED)) throw new Error(`No database at ${SHARED}: run "sync" first.`);
  const s = statSync(SHARED), stem = `gamedb-${process.getuid?.() ?? 0}-`, mine = `${stem}${Math.round(s.mtimeMs)}-${s.size}.db`, to = join(tmpdir(), mine);
  if (!existsSync(to)) { copyFileSync(SHARED, `${to}.part${process.pid}`); renameSync(`${to}.part${process.pid}`, to); for (const f of readdirSync(tmpdir())) if (f.startsWith(stem) && f.endsWith(".db") && f !== mine) rmSync(join(tmpdir(), f)); }
  return to;
}
function insert(db: DatabaseSync, table: string, row: Row) {
  const k = Object.keys(row); db.prepare(`INSERT INTO ${table} (${k.join(", ")}) VALUES (${k.map(() => "?").join(", ")})`).run(...k.map(c => row[c] ?? null));
}
/** Which games follow today's rules, and the role list: both change with the code, not with the games. */
function refresh(db: DatabaseSync) {
  db.exec("DELETE FROM roles");
  for (const r of ROLES) insert(db, "roles", { id: r.id, name: r.name, team: r.team, wolf: Number(r.tags.includes("wolf")), library: r.library });
  const set = db.prepare("UPDATE games SET current = ?, roster_name = ? WHERE epoch IS ? AND roster IS ? AND role_key IS ?");
  for (const g of db.prepare("SELECT DISTINCT epoch, roster, role_key FROM games WHERE epoch IS NOT NULL").all() as Record<string, string>[]) {
    let name = null; try { name = roster(g.roster).name ?? null; } catch { /* a deck outside gym/rosters */ }
    set.run(Number(isCurrent({ epoch: g.epoch, roster: g.roster, roleKey: g.role_key })), name, g.epoch, g.roster, g.role_key);
  }
}

const json = async (f: string) => JSON.parse(await readFile(f, "utf8"));
const jsonl = (s: string) => s.split("\n").filter(l => l.startsWith("{")).flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
async function sync() {
  if (has("app")) await pull();
  const dir = mkdtempSync(join(tmpdir(), "gamedb-sync-")), file = join(dir, "games.db");
  if (existsSync(SHARED) && !has("rebuild")) copyFileSync(SHARED, file);
  const db = open(file); db.exec("PRAGMA journal_mode = MEMORY; PRAGMA synchronous = OFF"); db.exec(SCHEMA);
  const seen = new Set((db.prepare("SELECT id FROM games").all() as { id: string }[]).map(r => r.id));
  let added = 0; const failed: string[] = [];
  const put = (r: Rows) => {
    if (seen.has(r.games.id as string)) return;
    db.exec("BEGIN");
    try { for (const [t, v] of Object.entries(r) as [string, Row | Row[]][]) for (const row of Array.isArray(v) ? v : [v]) insert(db, t, row); db.exec("COMMIT"); seen.add(r.games.id as string); added++; }
    catch (e) { db.exec("ROLLBACK"); throw e; }
  };
  const folder = async (path: string, led: Ledger) => put(!existsSync(`${path}/result.json`) ? ledgerGame(led) : aiGame(await json(`${path}/result.json`), await json(`${path}/game.json`), jsonl(await readFile(`${path}/requests.jsonl`, "utf8")), led));

  const jobs: { path: string; led: Ledger }[] = (readLedger(HOME) as unknown as Ledger[]).filter(l => !seen.has(l.label)).map(l => ({ path: join(HOME, l.raw ?? `runs/${l.session}/${l.label}`), led: { ...l, roster: canon(l.roster!), raw: l.raw ?? `runs/${l.session}/${l.label}` } }));
  // Folders of finished games from before the gym: sync --dir D --campaign ID.
  const extra = get("dir"), campaign = get("campaign");
  if (extra) {
    if (!campaign) throw new Error("--dir needs --campaign, a name for these games.");
    for (const d of readdirSync(extra)) if (existsSync(join(extra, d, "result.json")) && !seen.has(`${campaign}-${d}`)) jobs.push({ path: join(extra, d), led: { label: `${campaign}-${d}`, campaign, epoch: get("epoch") ?? "before-gym", roster: d.replace(/#\d+$/, ""), night: get("night") ?? "played", raw: get("raw") ?? join(extra, d) } });
  }
  // Each game is about 1 MB on a network mount: many small reads at once, few enough to stay light on memory.
  await Promise.all(Array.from({ length: 24 }, async () => { for (let j = jobs.pop(); j; j = jobs.pop()) { try { await folder(j.path, j.led); } catch (e) { failed.push(`${j.led.label}: ${(e as Error).message}`); } } }));
  // Games in the app: read again each time, since one still going has more to it now.
  if (has("app") || has("rebuild")) {
    const app = appGames(...exported()); failed.push(...app.failed);
    for (const r of app.rows) { for (const t of Object.keys(r)) db.prepare(`DELETE FROM ${t} WHERE ${t === "games" ? "id" : "game"} = ?`).run(r.games.id); if (seen.delete(r.games.id as string)) added--; put(r); }
  }

  refresh(db);
  const n = db.prepare("SELECT count(*) n FROM games").get() as { n: number };
  db.exec("VACUUM"); db.close();
  copyFileSync(file, `${SHARED}.part${process.pid}`); renameSync(`${SHARED}.part${process.pid}`, SHARED); rmSync(dir, { recursive: true });
  console.log(`${added} game(s) added, ${n.n} in ${SHARED}.`);
  if (failed.length) { console.log(`${failed.length} could not be loaded:\n${failed.slice(0, 20).join("\n")}`); process.exitCode = 1; }
}

const pct = (a: number, n: number) => (n ? `${Math.round((100 * a) / n)}%` : "-");
function table(rows: Record<string, unknown>[]) {
  if (has("json")) return console.log(JSON.stringify(rows, null, 1));
  if (!rows.length) return console.log("(no rows)");
  const cols = Object.keys(rows[0]); console.log(cols.join(" | ")); for (const r of rows) console.log(cols.map(c => (typeof r[c] === "number" && !Number.isInteger(r[c]) ? (r[c] as number).toFixed(3) : r[c] ?? "")).join(" | "));
}
function find(db: DatabaseSync, f: Flags) {
  const w = where(f), all = (q: string) => db.prepare(q).all() as Record<string, any>[];
  const wins = "count(*) games, sum(centaur_won) centaur, sum(werewolf_won) werewolf, sum(pyre_won) pyre";
  if (has("by")) return table(all(`SELECT ${get("by")} AS "by", ${wins} FROM games g WHERE ${w} GROUP BY 1 ORDER BY 2 DESC`));
  const t = all(`SELECT ${wins}, count(DISTINCT night_key) nights, sum(current = 1) today, sum(source = 'people') people FROM games g WHERE ${w}`)[0];
  if (!has("json")) console.log(`${t.games} game(s). Won by Centaurs ${t.centaur ?? 0} (${pct(t.centaur, t.games)}), Werewolves ${t.werewolf ?? 0} (${pct(t.werewolf, t.games)}), Pyre ${t.pyre ?? 0} (${pct(t.pyre, t.games)}). ${t.nights} different nights; ${t.today ?? 0} under today's rules; ${t.people ?? 0} played by people.`);
  if (has("count")) return;
  const rows = all(`SELECT id, roster, current, winner, (SELECT group_concat(dealt || CASE WHEN plays <> dealt THEN '>' || plays ELSE '' END || CASE WHEN fell THEN '*' ELSE '' END, ', ') FROM (SELECT * FROM seats WHERE game = g.id ORDER BY seat)) seats,
    (SELECT group_concat(dealt, ', ') FROM centre WHERE game = g.id) centre FROM games g WHERE ${w} ORDER BY ${has("random") ? "random()" : "at DESC"} LIMIT ${Number(get("limit") ?? 20)}`);
  if (has("json")) return console.log(JSON.stringify(rows, null, 1));
  if (has("show")) { for (const r of rows) { show(db, r.id); console.log("\n" + "=".repeat(80) + "\n"); } return; }
  if (rows.length) console.log("\nSeats in order: dealt, >card held at the vote if different, * eliminated.");
  for (const r of rows) console.log(`${r.id}${r.current === 0 ? " (older rules)" : ""}: ${r.winner} won. ${r.seats}. Centre: ${r.centre}`);
  if (t.games > rows.length) console.log(`... ${t.games - rows.length} more (--limit N)`);
}
function show(db: DatabaseSync, id: string) {
  const all = (q: string) => db.prepare(q).all(id) as Record<string, any>[], g = all("SELECT * FROM games WHERE id = ?")[0];
  if (!g) throw new Error(`No game "${id}".`);
  const seats = all("SELECT * FROM seats WHERE game = ? ORDER BY seat"), who = (n: number | null) => (n === null ? "nobody" : `${seats[n]?.name}`);
  const replays = g.night_key ? db.prepare("SELECT id, winner FROM games WHERE night_key = ? AND id <> ?").all(g.night_key, id) as Record<string, string>[] : [];
  console.log([
    `# ${id}: ${g.headline}`, `${g.roster ?? "table game"}${g.roster_name ? ` (${g.roster_name})` : ""}, ${g.at.slice(0, 10)}, ${g.current === null ? "rules as set at the table" : g.current ? "today's rules" : `older rules (${g.epoch})`}, night ${g.night}, talk ${g.talk}${g.valid ? "" : `, INVALID: ${g.invalid_why}`}`,
    `Deck: ${g.deck}`, ...(g.notes ? [`Notes: ${g.notes}`] : []),
    `Centre: ${all("SELECT * FROM centre WHERE game = ? ORDER BY card").map(c => `${c.card} ${c.dealt}${c.final !== c.dealt ? `>${c.final}` : ""}`).join(", ")}`,
    ...(replays.length ? [`Other days after this same night: ${replays.map(r => `${r.id} (${r.winner})`).join(", ")}`] : []), "", "## Seats",
    ...seats.map(s => `${s.seat} ${s.name}: ${s.dealt}${s.held !== s.dealt ? ` > ${s.held}` : ""}${s.plays !== s.held ? ` (as ${s.plays})` : ""}, ${s.team}, ${s.won ? "won" : "lost"}${s.fell ? ", ELIMINATED" : ""}; voted ${who(s.vote)}${s.vote_random ? " (random)" : ""}; ${s.votes_against} against${s.claim ? `; claimed ${s.claim}${s.claim_true ? "" : " (false)"}` : ""}${s.player ? `; ${s.player}/${s.model}` : ""}`),
  ].join("\n"));
  const events = all("SELECT * FROM events WHERE game = ? ORDER BY n"); if (events.length) console.log(`\n## Night\n${events.map(e => `[${e.step}] ${e.text}`).join("\n")}`);
  const messages = all("SELECT * FROM messages WHERE game = ? ORDER BY n"); if (messages.length) console.log(`\n## Talk\n${messages.map(m => `${m.n} ${m.seat === null ? m.name ?? "nobody" : who(m.seat)}${m.seal ? ` (sealed: ${m.seal}${m.forged ? ", forged" : ""})` : ""}: ${m.text}`).join("\n")}`);
  const actions = all("SELECT * FROM actions WHERE game = ? AND action <> 'server' AND action NOT LIKE 'chat.%' ORDER BY n");
  if (actions.length) console.log(`\n## Everything done\n${actions.map(a => `${a.at.slice(11, 19)} [${a.phase}] ${a.seat === null ? a.name ?? "" : who(a.seat)} ${a.action}${a.args && a.args !== "{}" ? ` ${a.args}` : ""}`).join("\n")}`);
  const turns = has("no-notes") ? [] : all("SELECT * FROM turns WHERE game = ? AND notes IS NOT NULL ORDER BY seat, n");
  if (turns.length) console.log(`\n## Private notes\n${turns.map(t => `${who(t.seat)} (${t.kind}${t.pick === null ? "" : `, ${t.kind === "vote" ? "votes" : "leans"} ${who(t.pick)}`}): ${t.notes}`).join("\n")}`);
}

try {
  if (cmd === "sync") await sync();
  else if (["find", "show", "sql", "schema"].includes(cmd)) {
    const db = open(local());
    if (cmd !== "schema") {
      const known = (db.prepare("SELECT count(*) n FROM games WHERE epoch IS NOT NULL AND epoch <> 'before-gym'").get() as { n: number }).n, ledger = new Set((readLedger(HOME) as unknown as Ledger[]).map(l => l.label)).size;
      if (ledger > known) console.error(`(${ledger - known} recorded game(s) are not in the database yet: run "sync".)`);
      db.exec("PRAGMA busy_timeout = 10000"); refresh(db); db.exec("PRAGMA query_only = 1");
    }
    if (cmd === "find") find(db, flags);
    else if (cmd === "show") for (const id of rest) show(db, id);
    else if (cmd === "sql") table(db.prepare(rest[0]).all() as Record<string, unknown>[]);
    else console.log((db.prepare("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL ORDER BY type").all() as { sql: string }[]).map(r => r.sql).join("\n"));
  } else console.log(execFileSync("sed", ["-n", "2,12p", `${REPO}/sim/gamedb/cli.ts`]).toString());
} catch (e) { console.error((e as Error).message); process.exit(1); }
