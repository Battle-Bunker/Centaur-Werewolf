/**
 * The players' studio (docs/gym/PLAYERS.md): rival authors, each seeing different past games, write and revise the AI
 * players. This tool gives an author what it may see, checks what it wrote, and says how its last bets went.
 *
 *   npx tsx sim/gym/studio.ts brief <author> [--games 8]   what this author may see, and its task (Markdown, on stdout)
 *   npx tsx sim/gym/studio.ts check                        lint every authored player (gym/family/players/<id>.json)
 *   npx tsx sim/gym/studio.ts form [--since ISO]           every player's record and habits, one row per revision
 *
 * What an author may see is decided here, by gym/family/authors/<id>.json `sees`, and nowhere else: an author agent is told
 * to read its brief and no other file. Different eyes are what keeps the pool from converging on one style.
 */
import { DatabaseSync } from "node:sqlite";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { OPEN_PROMPT, type PlayerSpec } from "../../shared/aiPrompt.ts";
import { fronts } from "../balance/suspense.ts";
import { HOME, REPO } from "./epoch.ts";

export interface Author { id: string; players: string[]; sees: "own" | "talk" | "numbers" | "rivals" | "drama"; belief: string }
export interface Authored extends PlayerSpec {
  author?: string; parent?: string | null;
  /** The revision's diary, newest last: what changed, why, and a bet that games can lose. */
  revisions?: { rev: number; at: string; change: string; because: string; bet: string }[];
}
interface Seat { game: string; seat: number; name: string; player: string | null; model: string; dealt: string; plays: string; team: string; won: number; fell: number; vote: number | null; vote_team: string | null; claim: string | null; claim_true: number | null }

const argv = process.argv.slice(2), flag = (n: string) => { const i = argv.indexOf(`--${n}`); return i > 0 ? argv[i + 1] : undefined; };
const read = <T>(f: string) => JSON.parse(readFileSync(f, "utf8")) as T;
export const PLAYERS = `${REPO}/gym/family/players`;
const author = (id: string) => read<Author>(`${REPO}/gym/family/authors/${id}.json`);
const all = () => readdirSync(PLAYERS).filter(f => f.endsWith(".json")).map(f => read<Authored>(`${PLAYERS}/${f}`));

/** What is wrong with an authored player, if anything. Lengths are budgets: every seat reads its layer on every turn. */
export function faults(p: Authored, names: string[] = []): string[] {
  const out: string[] = [], long = (what: string, s: string | undefined, max: number) => { if (!s?.trim()) out.push(`${what} is empty`); else if (s.length > max) out.push(`${what} has ${s.length} characters, at most ${max}`); };
  if (p.core !== "open") out.push(`core must be "open"`);
  if (!/^[A-Z][\p{L}]{3,11}$/u.test(p.name ?? "")) out.push("name: one capitalised word of 4 to 12 letters");
  long("persona", p.persona, 500);
  for (const k of ["centaur", "werewolf", "pyre"] as const) long(`playbook.${k}`, p.playbook?.[k], 700);
  if (p.playbook?.night) long("playbook.night", p.playbook.night, 300);
  for (const [k, v] of Object.entries(p.knows ?? {})) { long(`knows.${k}`, v, 160); if (names.length && !names.includes(k)) out.push(`knows.${k}: no such player`); }
  const text = JSON.stringify([p.persona, p.playbook]);
  if (/\b(at most|no more than|maximum of|only) (one|two|three|four|five|\d+) (messages?|turns?)\b/i.test(text)) out.push("no limit on how many messages a player may send");
  if (/\bseat \d/i.test(text)) out.push("a playbook cannot know seat numbers");
  if (/\b(system prompt|json|simulation|language model|other seats' files)\b/i.test(text)) out.push("a player knows nothing outside the game");
  const last = p.revisions?.[p.revisions.length - 1];
  if (!last || last.rev !== p.rev) out.push("the newest revision has no diary entry with the same rev");
  else if (!last.bet?.trim()) out.push("the newest revision has no bet");
  return out;
}

const db = () => new DatabaseSync(`${HOME}/games.db`, { readOnly: true });
type Db = DatabaseSync;
const rows = <T>(d: Db, q: string, ...a: (string | number)[]) => d.prepare(q).all(...a) as T[];
const TALKED = `SELECT id FROM games WHERE source = 'ai' AND valid = 1 AND talk = 'flow'`;

/** One game as told afterwards: the cards at the end, the talk, and the thoughts of the seats in `minds`. */
function tell(d: Db, id: string, minds: (s: Seat) => boolean): string {
  const g = rows<{ deck: string; headline: string; notes: string }>(d, "SELECT deck, headline, notes FROM games WHERE id = ?", id)[0];
  const seats = rows<Seat>(d, "SELECT * FROM seats WHERE game = ? ORDER BY seat", id), name = (s: number | null) => seats.find(x => x.seat === s)?.name ?? "nobody";
  const thoughts = rows<{ seat: number; notes: string; kind: string }>(d, "SELECT seat, notes, kind FROM turns WHERE game = ? AND kind != 'plan' ORDER BY n", id);
  const talk = rows<{ seat: number; text: string }>(d, "SELECT seat, text FROM messages WHERE game = ? AND phase = 'day' ORDER BY n", id);
  return [
    `### ${[g.headline, g.notes].filter(Boolean).join(" ")}`,
    `Cards in play: ${(() => { try { return (JSON.parse(g.deck) as string[]).join(", "); } catch { return g.deck; } })()}`,
    ...seats.map(s => `- ${s.name}${s.player ? ` (${s.player})` : ""}: ${s.dealt}${s.plays !== s.dealt ? `, ended as ${s.plays}` : ""}, ${s.team}, ${s.won ? "won" : "lost"}${s.fell ? ", ELIMINATED" : ""}; voted ${name(s.vote)}`), "",
    ...talk.map(m => `${name(m.seat)}: ${m.text}`), "",
    ...seats.filter(minds).flatMap(s => [`What ${s.name} was thinking:`, ...thoughts.filter(t => t.seat === s.seat && t.notes).map(t => `- ${t.kind === "vote" ? "(vote) " : ""}${t.notes.slice(0, 350)}`), ""]),
  ].join("\n");
}

const TEAMS = ["centaur", "werewolf", "pyre"];
const pct = (x: number | null) => (x === null || Number.isNaN(x) ? "-" : `${Math.round(100 * x)}%`);
/** The field in numbers: how often each habit went with winning, by team. */
function numbers(d: Db): string {
  const seats = rows<Seat & { msgs: number; first_n: number | null; claim_n: number | null; questions: number; accused: number | null }>(d, `SELECT s.*, (SELECT count(*) FROM messages m WHERE m.game = s.game AND m.seat = s.seat AND m.phase = 'day') msgs,
    (SELECT min(n) FROM messages m WHERE m.game = s.game AND m.seat = s.seat AND m.phase = 'day') first_n,
    (SELECT min(n) FROM claims c WHERE c.game = s.game AND c.seat = s.seat AND c.kind = 'role') claim_n,
    (SELECT count(*) FROM messages m WHERE m.game = s.game AND m.seat = s.seat AND m.phase = 'day' AND m.text LIKE '%?%') questions
    FROM seats s WHERE s.game IN (${TALKED}) AND s.team IN ('centaur', 'werewolf', 'pyre')`);
  const byGame = new Map<string, typeof seats>(); for (const s of seats) (byGame.get(s.game) ?? byGame.set(s.game, []).get(s.game)!).push(s);
  const start = new Map(rows<{ game: string; n: number }>(d, `SELECT game, min(n) n FROM messages WHERE phase = 'day' GROUP BY game`).map(x => [x.game, x.n]));
  const roles = new Map<string, number>(); // how many distinct first claims a player made: a changed story
  for (const c of rows<{ game: string; seat: number; k: number }>(d, `SELECT game, seat, count(DISTINCT role) k FROM claims WHERE kind = 'role' AND target = seat GROUP BY game, seat`)) roles.set(`${c.game}/${c.seat}`, c.k);
  const cut = (title: string, f: (s: typeof seats[number]) => string | null) => {
    const kinds = new Map<string, Map<string, number[]>>();
    for (const s of seats) { const k = f(s); if (k === null) continue; const t = kinds.get(k) ?? kinds.set(k, new Map()).get(k)!; (t.get(s.team) ?? t.set(s.team, []).get(s.team)!).push(s.won); }
    const cell = (xs: number[] = []) => (xs.length < 15 ? "-" : `${pct(xs.reduce((a, b) => a + b, 0) / xs.length)} of ${xs.length}`);
    return [`\n**${title}**\n`, "| | Centaurs won | Werewolf team won | Pyre won |", "|---|---|---|---|", ...[...kinds].sort().map(([k, t]) => `| ${k} | ${TEAMS.map(x => cell(t.get(x))).join(" | ")} |`)].join("\n");
  };
  const since = (s: typeof seats[number], n: number) => n - (start.get(s.game) ?? n), bin = (n: number, cuts: number[]) => { const i = cuts.findIndex(c => n <= c), lo = i > 0 ? cuts[i - 1] + 1 : i === 0 ? 0 : cuts[cuts.length - 1] + 1; return i < 0 ? `${lo} or more` : lo === cuts[i] ? `${lo}` : `${lo} to ${cuts[i]}`; };
  return [`Over ${byGame.size} games. Each cell: how often a player of that team won, and how many such players. Habits and winning go together for many reasons; these are not causes.`,
    cut("All players", () => "all"),
    cut("When they first named a role for themselves (messages said at the table before it)", s => (s.claim_n === null ? "never" : bin(since(s, s.claim_n), [0, 2, 4, 7]))),
    cut("Whether that first claim was true", s => (s.claim_true === null ? null : s.claim_true ? "true" : "false")),
    cut("How many different roles they claimed", s => `${Math.min(3, roles.get(`${s.game}/${s.seat}`) ?? 0)}${(roles.get(`${s.game}/${s.seat}`) ?? 0) >= 3 ? " or more" : ""}`),
    cut("How much they said, against an equal share of the talk", s => { const total = byGame.get(s.game)!.reduce((a, x) => a + x.msgs, 0), share = s.msgs / (total / byGame.get(s.game)!.length); return share < 0.6 ? "1. much less" : share < 0.9 ? "2. less" : share < 1.15 ? "3. about equal" : "4. more"; }),
    cut("Share of their messages that asked something", s => (s.msgs ? (s.questions / s.msgs < 0.2 ? "1. under a fifth" : s.questions / s.msgs < 0.6 ? "2. some" : "3. most") : null)),
    cut("Votes they received", s => { const n = byGame.get(s.game)!.filter(x => x.vote === s.seat).length; return bin(n, [0, 1, 2]); }),
    cut("Their vote", s => { const n = byGame.get(s.game)!.filter(x => x.vote === s.vote && x.seat !== s.seat).length; return n === 0 ? "alone" : n === 1 ? "with one other" : "with several"; }),
    cut("Team of the player they voted for", s => s.vote_team),
    "\n**What each team claims first**\n", ...TEAMS.map(t => { const c = new Map<string, number[]>(); for (const s of seats) if (s.team === t && s.claim) (c.get(s.claim) ?? c.set(s.claim, []).get(s.claim)!).push(s.won); return `- ${t}: ${[...c].sort((a, b) => b[1].length - a[1].length).slice(0, 9).map(([r, w]) => `${r} ${w.length} (won ${pct(w.reduce((a, b) => a + b, 0) / w.length)})`).join(", ")}`; }),
  ].join("\n");
}

/** Games that turned: the front suspect at half-time was not the one who fell, or readers called them good. */
function turned(d: Db, within: string): string[] {
  const leans = new Map<string, { seat: number; pick: number }[]>();
  for (const x of rows<{ game: string; seat: number; pick: number }>(d, `SELECT game, seat, pick FROM turns WHERE kind = 'speak' AND pick IS NOT NULL AND game IN (${within}) ORDER BY game, n`)) (leans.get(x.game) ?? leans.set(x.game, []).get(x.game)!).push(x);
  const fell = new Map<string, number[]>(); for (const x of rows<{ game: string; seat: number }>(d, `SELECT game, seat FROM seats WHERE fell AND game IN (${within})`)) (fell.get(x.game) ?? fell.set(x.game, []).get(x.game)!).push(x.seat);
  const liked = new Map<string, number[]>(), dir = `${HOME}/ledger/reviews`;
  if (existsSync(dir)) for (const f of readdirSync(dir).filter(f => f.endsWith(".jsonl"))) for (const l of readFileSync(`${dir}/${f}`, "utf8").split("\n")) { try { const r = JSON.parse(l) as { label: string; interest: number }; if (Number.isFinite(r.interest)) (liked.get(r.label) ?? liked.set(r.label, []).get(r.label)!).push(r.interest); } catch { /* not a row */ } }
  return [...leans].map(([game, ls]) => {
    const f = fronts(ls, new Set(ls.map(l => l.seat)).size).fronts, half = f[f.length >> 1], changes = f.filter((x, i) => i > f.length / 2 && x !== f[i - 1]).length, marks = liked.get(game);
    return { game, score: (f.length >= 4 && !fell.get(game)?.includes(half) ? 2 : 0) + changes + (marks ? marks.reduce((a, b) => a + b, 0) / marks.length - 5 : 0) };
  }).filter(x => x.score >= 2).sort((a, b) => b.score - a.score).map(x => x.game);
}

/** A player's record, one row per revision: wins against what the same team won in the same campaigns, and habits. */
function form(d: Db, ids: string[], since = ""): string {
  const out = ["| player | games | won, as Centaur | as Werewolf team | as Pyre | messages | characters each | first claim true | never claimed | fell |", "|---|---|---|---|---|---|---|---|---|---|"];
  for (const id of ids) {
    const s = rows<Seat & { msgs: number; chars: number }>(d, `SELECT s.*, (SELECT count(*) FROM messages m WHERE m.game = s.game AND m.seat = s.seat AND m.phase = 'day') msgs, (SELECT avg(length(text)) FROM messages m WHERE m.game = s.game AND m.seat = s.seat AND m.phase = 'day') chars
      FROM seats s JOIN games g ON g.id = s.game WHERE g.id IN (${TALKED}) AND (s.player = ? OR s.player LIKE ?) AND g.at > ?`, id, `${id}@%`, since);
    if (!s.length) continue;
    const avg = (f: (x: typeof s[number]) => number | null) => { const v = s.map(f).filter((x): x is number => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const by = (t: string) => { const x = s.filter(y => y.team === t); return x.length ? `${x.filter(y => y.won).length} of ${x.length}` : "-"; };
    out.push(`| ${id} | ${s.length} | ${TEAMS.map(by).join(" | ")} | ${avg(x => x.msgs)!.toFixed(1)} | ${Math.round(avg(x => x.chars) ?? 0)} | ${pct(avg(x => x.claim_true))} | ${pct(avg(x => (x.claim === null ? 1 : 0)))} | ${pct(avg(x => x.fell))} |`);
  }
  return out.join("\n");
}

const pick = <T>(xs: T[], n: number) => [...xs].sort(() => Math.random() - 0.5).slice(0, n);
function evidence(d: Db, a: Author, n: number): string {
  const games = (sql: string) => rows<{ id: string }>(d, sql).map(x => x.id);
  const mine = a.players.map(p => `'${p}'`).join(","), isMine = (s: Seat) => a.players.includes((s.player ?? "").split("/")[0].split("@")[0]);
  // The newest epoch that has enough games to choose from: habits of an older one are still better than nothing.
  const latest = games(`${TALKED} ORDER BY at DESC LIMIT 400`), within = latest.map(g => `'${g}'`).join(",");
  const own = games(`SELECT DISTINCT s.game id FROM seats s JOIN games g ON g.id = s.game WHERE s.player IN (${mine}) AND g.id IN (${TALKED}) ORDER BY g.at DESC LIMIT 60`);
  switch (a.sees) {
    case "own": {
      if (own.length) { const lost = own.filter(g => rows<Seat>(d, "SELECT * FROM seats WHERE game = ?", g).some(s => isMine(s) && !s.won)); return [...pick(lost, Math.ceil(n * 0.7)), ...pick(own.filter(g => !lost.includes(g)), Math.floor(n * 0.3))].map(g => tell(d, g, isMine)).join("\n\n"); }
      return "Your players have not played yet. Take these seats as if they had been yours: other players sat in them, and you see one mind per game.\n\n" + pick(latest, n).map(g => { const losers = rows<Seat>(d, "SELECT * FROM seats WHERE game = ? AND won = 0", g), me = pick(losers, 1)[0]?.seat; return tell(d, g, s => s.seat === me); }).join("\n\n");
    }
    case "talk": return pick(latest, n).map(g => tell(d, g, () => false)).join("\n\n");
    case "numbers": return numbers(d);
    case "rivals": {
      const rivals = [...new Set(rows<{ player: string }>(d, `SELECT DISTINCT player FROM seats WHERE game IN (${within}) AND player IS NOT NULL`).map(x => x.player.split("/")[0].split("@")[0]))].filter(p => !a.players.includes(p));
      return `How the others play, over their recent games:\n\n${form(d, rivals)}\n\n${pick(latest, n).map(g => tell(d, g, () => false)).join("\n\n")}`;
    }
    case "drama": return pick(turned(d, within).slice(0, 40), Math.ceil(n * 0.75)).map(g => tell(d, g, s => s.team !== "centaur")).join("\n\n");
  }
}

function brief(id: string) {
  const a = author(id), pool = all(), mine = pool.filter(p => a.players.includes(p.id)), d = db();
  const others = pool.filter(p => p.name && !a.players.includes(p.id));
  return `# You are the author "${a.id}"

${a.belief}

You write two players for the simulated tables of Centaur Werewolf: ${a.players.join(" and ")}. Four rival authors do the same, each
seeing different things. Your players sit at tables with theirs, on strong and on cheap models.

## What a good player is
- It wins, on every team, against people who are trying.
- It makes the game worth playing for everybody: it lies boldly and well, or catches a liar by a clever step, or takes a risk
  at the right moment. Readers judge the games too. A player who wins by being dull, safe or silent counts as a loss.
- It is somebody. At a table of friends you would know its voice with the names covered. Your two players must differ from each
  other in temperament, in what they do with the truth, and in how they talk.
- It plays as people do: it does not recite its whole night at once by reflex, tally votes like a clerk or argue in paragraphs,
  unless that is its character. It reads tone and motive, holds things back, changes its mind, gets things wrong.
- It is brief to read: every word of it is read on every turn.

## The rules of writing
- Files: gym/family/players/<id>.json, and only your two. Fields: "id", "name" (one plain first name, the same for ever), "author": "${a.id}",
  "core": "open", "rev", "parent": null, "born", "scaffold": { "format": "agent", "aids": [] },
  "persona" (up to 500 characters: temperament, history with the game, how they talk; two short sample phrases help most),
  "playbook": { "centaur", "werewolf", "pyre" (up to 700 characters each), "night" (up to 300, optional) },
  "knows": { "<player id>": "<what your player thinks of them, up to 160 characters>" } (optional; only from what you have seen),
  "revisions": [ { "rev", "at" (ISO date), "change", "because" (what in your evidence), "bet" } ].
- A playbook is habits and judgement, not rules of the game and no script: when to speak first, what to lie about, which small
  signs to act on, when to risk it. Concrete beats general: "ask the second claimer what they saw before giving my own card"
  beats "be strategic". The players know the rules and every card in play.
- The bet is one thing that games can prove wrong, such as "as a Werewolf, falls in under 30% of games", with your reason.
- To revise: raise "rev" by one, change one or two things, add a diary entry, and say in "because" whether the last bet held. Keep what works.
- No private signals between your two players, no limits on how many messages to send, nothing outside the game.

## What every player is told about the game (before the deck and the card texts)

${OPEN_PROMPT}

## Your players now

${mine.length ? mine.map(p => `\`\`\`json\n${JSON.stringify(p, null, 1)}\n\`\`\``).join("\n") : "None yet: write both, rev 0."}
${mine.length ? `\nTheir record:\n\n${form(d, a.players) || "(no games yet)"}\n` : ""}
Rivals who may sit with them: ${others.length ? others.map(p => `${p.name} (${p.id})`).join(", ") : "not named yet"}.

## What you may see

${evidence(d, a, Number(flag("games") ?? 8))}
`;
}

if (process.argv[1]?.endsWith("studio.ts")) {
  if (argv[0] === "brief" && argv[1]) console.log(brief(argv[1]));
  else if (argv[0] === "check") {
    const pool = all(), ids = pool.map(p => p.id), authored = pool.filter(p => p.author); let bad = 0;
    for (const p of authored) { const f = faults(p, ids); if (pool.some(q => q !== p && q.name === p.name)) f.push(`the name ${p.name} is taken`); if (f.length) bad++; console.log(`${p.id} rev ${p.rev}: ${f.length ? f.join("; ") : "ok"}`); }
    process.exit(bad ? 1 : 0);
  } else if (argv[0] === "form") console.log(form(db(), all().map(p => p.id), flag("since") ?? ""));
  else { console.error("usage: studio.ts brief <author> [--games 8] | check | form [--since ISO]"); process.exit(2); }
}
