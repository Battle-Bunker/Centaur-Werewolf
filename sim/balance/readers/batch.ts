/**
 * Prepares played games for blind readers (docs/balance/INTERESTING.md).
 *   npx tsx sim/balance/readers/batch.ts --out DIR --key FILE [--games 60] [--rosters A,B] [--campaign gbo3] [--seed 1]
 * Writes one anonymous transcript per game and one job file per six games into DIR (give a reader only its job file), and the
 * label of each game into FILE, which must lie outside DIR. One game per night; games already in $GYM_HOME/ledger/reviews are skipped.
 *   npx tsx sim/balance/readers/batch.ts --collect --out DIR --key FILE --name NAME --model sonnet
 * Appends the answers to $GYM_HOME/ledger/reviews/NAME.jsonl.
 */
import { DatabaseSync } from "node:sqlite";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ROLES } from "../../../shared/roles";

const here = dirname(fileURLToPath(import.meta.url));
const arg = (n: string, d = "") => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1] ?? d; };
const GYM = process.env.GYM_HOME ?? "/mnt/project-files/gym";
const out = resolve(arg("out")), keyFile = resolve(arg("key"));
if (!arg("out") || !arg("key")) throw new Error("--out and --key are needed");
if (keyFile.startsWith(out + "/")) throw new Error("the key must lie outside the readers' folder");
const reviews = join(GYM, "ledger", "reviews");
type Row = Record<string, any>;

if (process.argv.includes("--collect")) {
  const key = JSON.parse(readFileSync(keyFile, "utf8")) as Record<string, { label: string; roster: string }>;
  const rows: string[] = [];
  for (const f of readdirSync(join(out, "out")).filter(f => f.endsWith(".json")))
    for (const r of JSON.parse(readFileSync(join(out, "out", f), "utf8")) as Row[]) {
      const g = key[`G${String(r.game).replace(/\D/g, "").padStart(3, "0")}`];
      if (!g) throw new Error(`${f}: unknown game ${r.game}`);
      const { game: _g, rank: _r, deception, deduction, close, from, ...rest } = r;
      rows.push(JSON.stringify({ at: new Date().toISOString(), ...g, reader: f.split("-")[0], ...rest, tags: [`deception:${deception}`, `deduction:${deduction}`, `close:${close}`, `from:${from}`], batch: f.slice(0, -5), model: arg("model", "sonnet") }));
    }
  mkdirSync(reviews, { recursive: true });
  appendFileSync(join(reviews, `${arg("name", "readers")}.jsonl`), rows.join("\n") + "\n");
  console.log(`${rows.length} readings saved`);
} else {
  const db = new DatabaseSync(join(GYM, "games.db"), { readOnly: true });
  const all = (q: string, ...p: any[]) => db.prepare(q).all(...p) as Row[];
  let seed = Number(arg("seed", "1")) >>> 0;
  const rnd = () => { seed = (seed + 0x6d2b79f5) >>> 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
  const shuffle = <T>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const read = new Set<string>();
  if (existsSync(reviews)) for (const f of readdirSync(reviews).filter(f => f.endsWith(".jsonl"))) for (const l of readFileSync(join(reviews, f), "utf8").split("\n")) if (l) read.add(JSON.parse(l).label);
  const only = arg("rosters").split(",").filter(Boolean), campaign = arg("campaign");
  const games = shuffle(all("SELECT id, roster, night_key FROM games WHERE valid = 1 AND epoch = (SELECT epoch FROM games WHERE epoch IS NOT NULL ORDER BY at DESC LIMIT 1) AND messages > 8"
    + (campaign ? " AND campaign = ?" : ""), ...(campaign ? [campaign] : []))).filter(g => !read.has(g.id) && (!only.length || only.includes(g.roster)));
  const nights = new Set<string>(), byRoster = new Map<string, Row[]>();
  for (const g of games) if (!nights.has(g.night_key)) { nights.add(g.night_key); byRoster.set(g.roster, [...byRoster.get(g.roster) ?? [], g]); }
  const want = Number(arg("games", "60")), picked: Row[] = [];
  for (let i = 0; picked.length < want && [...byRoster.values()].some(v => v.length > i); i++) for (const v of byRoster.values()) if (v[i] && picked.length < want) picked.push(v[i]);

  // --ids FILE: read exactly these games, given as one array of labels per reader (to compare matched pairs in one stack).
  const stacks = arg("ids") ? JSON.parse(readFileSync(arg("ids"), "utf8")) as string[][] : null;
  if (stacks) picked.splice(0, picked.length, ...stacks.flat().map(id => all("SELECT id, roster, night_key FROM games WHERE id = ?", id)[0]));

  const byName = new Map(Object.values(ROLES).map(r => [r.name, r]));
  const transcript = (id: string) => {
    const g = all("SELECT * FROM games WHERE id = ?", id)[0], seats = all("SELECT * FROM seats WHERE game = ? ORDER BY seat", id);
    const name = (s: number | null) => seats.find(x => x.seat === s)?.name ?? "nobody";
    const deck = String(g.deck).split(",").map(x => x.trim());
    return [`${g.players} players, ${g.centre} cards face down in the centre.`, "", "CARDS IN THIS DECK",
      ...[...new Set(deck)].map(n => { const k = deck.filter(x => x === n).length, r = byName.get(n); return `- ${n}${k > 1 ? ` x${k}` : ""} (${r?.team}): ${r?.blurb}`; }),
      "", "WHO HELD WHAT (the players do not know this)",
      ...seats.map(s => `- ${s.name}: dealt ${s.dealt}${s.plays !== s.dealt ? `, ended the night holding ${s.plays}` : ""} (${s.team} team at dawn)`),
      "", "THE NIGHT", ...all("SELECT text FROM events WHERE game = ? AND kind IN ('look','swap','disguise','copy','compare','team','watch','learned','census','count') ORDER BY n", id).filter(e => !e.text.includes("nobody else")).map(e => `- ${e.text}`),
      "", "THE TALK", ...all("SELECT seat, text FROM messages WHERE game = ? AND phase = 'day' ORDER BY n", id).map(m => `${m.seat === null ? "-" : name(m.seat)}: ${m.text}`),
      "", "THE VOTE", ...seats.map(s => `- ${s.name} voted for ${name(s.vote)}`),
      "", "RESULT", g.headline, `Winners: ${seats.filter(s => s.won).map(s => s.name).join(", ") || "nobody"}`].join("\n").replaceAll("(random: no rule)", "");
  };

  const personas = JSON.parse(readFileSync(join(here, "personas.json"), "utf8")) as Record<string, string>, names = Object.keys(personas);
  for (const d of ["", "jobs", "out"]) mkdirSync(join(out, d), { recursive: true });
  writeFileSync(join(out, "BRIEF.md"), readFileSync(join(here, "BRIEF.md")));
  const key: Record<string, { label: string; roster: string }> = {}, count = stacks?.length ?? Math.ceil(picked.length / 6);
  let n = 0;
  for (let b = 0; b < count; b++) {
    const files = shuffle(picked.filter((g, i) => (stacks ? stacks[b].includes(g.id) : i % count === b))).map(g => {
      const k = `G${String(++n).padStart(3, "0")}`; key[k] = { label: g.id, roster: g.roster };
      writeFileSync(join(out, `${k}.txt`), transcript(g.id)); return `- ${join(out, `${k}.txt`)}`;
    });
    const who = names[b % names.length], job = `${who}-${b}`;
    writeFileSync(join(out, "jobs", `${job}.md`), `${personas[who]}\n\nFirst read ${join(out, "BRIEF.md")} and do what it says.\n\nYour games, in this order (read each file whole, and no other file here):\n${files.join("\n")}\n\nWrite your answer to ${join(out, "out", `${job}.json`)}. Do it all yourself: no subagents, no scripts that judge.\n`);
  }
  writeFileSync(keyFile, JSON.stringify(key, null, 1));
  console.log(`${picked.length} games in ${count} jobs. Start one reader per file in ${join(out, "jobs")}: "Read <file> and do exactly what it says."`);
}
