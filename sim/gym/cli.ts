/**
 * The training gym (docs/gym/README.md): one CLI for a pausable, resumable campaign of all-AI games.
 *
 *   npx tsx sim/gym/cli.ts status                      what is settled, what is open, spend, pause flag
 *   npx tsx sim/gym/cli.ts next --slots 20 [--start]   claim games whose seats fit in N subagent slots; writes each game's
 *                                                       spec, starts its runner (with --start), prints the seat prompts
 *   npx tsx sim/gym/cli.ts record                      read finished runs, append ledger rows, release claims
 *   npx tsx sim/gym/cli.ts spend --tokens N --seats K [--note text]   meter what the seat subagents used
 *   npx tsx sim/gym/cli.ts report                      write $GYM_HOME/status.md (roster scores, player ratings)
 *   npx tsx sim/gym/cli.ts pause | resume              set or clear the pause flag (next refuses while paused)
 *   npx tsx sim/gym/cli.ts import --dir D --campaign ID  append ledger rows for games played outside the gym
 *                                                       (e.g. the 9 Dec family census in $GYM_HOME/census/)
 *
 * Every game serves both goals: status and sim/gym/joint.ts fit roster/draw effects and member skill together.
 *
 * Definitions (reviewed, in git): gym/policy.json, gym/campaigns/<id>.json, gym/rosters/<id>.json, gym/family/<id>.json.
 * Live state (append-only, shared by every session): $GYM_HOME (default /mnt/project-files/gym/) ledger/*.jsonl.
 * Everything derived (draw posteriors, roster scores, player ratings) is recomputed from the ledger by fold().
 *
 * A DRAW is a roster + deal seed + night seed with a random-target night (sim/ai-runner.ts scenario.night "random"):
 * deal and night are fixed, only the day is played again. Replays of a draw must share one fingerprint.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { spawn, execSync } from "node:child_process";
import { resolve } from "node:path";
import { ROLE } from "../../shared/roles.ts";
import { canon, drawKey, joint, toMarkdown, type Row as JointRow } from "./joint.ts";
import { belief } from "../balance/prior.ts";
import { fairRange, nightKey, teamPriors, type Game as BoardGame } from "../balance/report.ts";
import { follows, FOLLOW_WEIGHT, type Arm, type SkillGame, type Tier } from "../balance/skill.ts";
import { armTeams, dawnTeams, isSkewed, nextArm, pairOf, tiersFor, type Skew } from "./dawn.ts";
import { definition, HARNESS_EPOCH, HOME, isCurrent, sound, REPO, roleKey, roster, type Roster } from "./epoch.ts";

const SESSION = process.env.GYM_SESSION ?? (process.env.CLAUDE_CODE_SESSION_ID ?? `s${process.pid}`).slice(-12);
const RUNS = resolve(REPO, "sim/runs/gym");
const QUEUE = process.env.GYM_QUEUE ?? "/tmp/gym-q";
const argv = process.argv.slice(2);
const flag = (n: string, d?: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const has = (n: string) => argv.includes(`--${n}`);
const readJson = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8"));
const readJsonl = <T>(dir: string): T[] => existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith(".jsonl")).flatMap(f => readFileSync(`${dir}/${f}`, "utf8").split("\n").filter(Boolean).flatMap(l => { try { return [JSON.parse(l) as T]; } catch { return []; } })) : [];
const append = (kind: string, row: object) => { mkdirSync(`${HOME}/ledger/${kind}`, { recursive: true }); appendFileSync(`${HOME}/ledger/${kind}/${SESSION}.jsonl`, JSON.stringify({ at: new Date().toISOString(), session: SESSION, ...row }) + "\n"); };

// ───────────── definitions ─────────────
interface Policy { campaign: string; timers: { dusk: number; day: number; vote: number }; claimTtlMin: number; stop: { minReplays: number; maxReplays: number; maxReplays3: number; live: number; live3: number; lopsided: number; confidence: number }; budget: { tokenCap: number; tokensPerSeatGame: Record<string, number> }; stopNewGamesAt?: string; /** Most subagent seats one worker fills per batch (lowered near the end of the quota). */ maxSlots?: number }
interface Player { member?: string; id: string; model: "opus" | "sonnet" | "haiku"; style: string; strategy: string; parent?: string; retired?: boolean }
interface Campaign { id: string; rosters: string[]; /** Played only once every draw of `rosters` is settled or claimed. */ later?: string[]; draws: number; /** Old style (c1): seat-prompt players in gym/family/<id>.json. */ players?: string[]; /** New style: family members (gym/family/players/<id>.json, docs/design/ai-family.md) crossed with models. */ members?: string[]; models?: Tier[]; mix?: "random" | "single"; weight?: Record<string, number>;
  /** "random" (default): random-target night, so a draw is deal + night and only the day is replayed.
   * "played": seats choose their night actions, so a draw is the deal only and night play counts toward skill. Skewed
   * draws stay random even then: their models are dealt by team at dawn. */
  night?: "random" | "played";
  /** Lengths of the discussion in seconds of talk, counted as if spoken aloud (shared/ai.ts spokenSeconds); each draw has one of them. */
  talkSeconds?: number[];
  /** Seed namespace of the draws (default: the campaign id). Set it to an earlier campaign's id to keep replaying its draws. */
  seeds?: string;
  /** "depth" (default): finish draws that are already started before opening new ones; "breadth": fewest replays first. */
  order?: "depth" | "breadth" | "explore";
  /** "explore" (roster discovery): every roster first gets `probe` games in list order (or by the predictors' ranking,
   * $GYM_HOME/predictions-rank.json), in pairs of replays of one draw. As more rosters are
   * probed, more games go to those a Thompson sample of (balance of team shares x how often the favoured team wins; x flip rate without skewed games) likes, up to `maxGames` each. */
  probe?: number; maxGames?: number;
  /** Skewed draws ("explore" only): every `every`-th draw of a roster is played once per team with that team's players, as
   * the night left it, all on the strong tier and everyone else on the weak one (docs/balance/SKILL.md). */
  skew?: Skew;
  /** Games to finish first for named rosters, instead of `probe`: how the lead deepens an experiment or a leader. */
  target?: Record<string, number>;
  /** Replays of one draw allowed in one batch (default 4 with depth, 2 with breadth). */
  perBatch?: number;
  /** "distinct" (default): members drawn without replacement within a game, each seat's model drawn on its own.
   * "random": every seat drawn independently from members x models. */
  seating?: "distinct" | "random";
  /** Imported games only (no new games are queued for it). */
  imported?: boolean }
/** gym/policy.json, with the live overrides of a running campaign ($GYM_HOME/live.json) on top. */
const policy = (): Policy => ({ ...readJson<Policy>(`${REPO}/gym/policy.json`), ...(existsSync(`${HOME}/live.json`) ? readJson<Partial<Policy>>(`${HOME}/live.json`) : {}) });
/** During a campaign the shared copy wins, so rosters can be added to the queue between batches. */
const campaign = (id = policy().campaign): Campaign => (existsSync(`${HOME}/campaigns/${id}.json`) ? readJson<Campaign>(`${HOME}/campaigns/${id}.json`) : definition<Campaign>("campaigns", id));
const gitSha = () => execSync("git rev-parse HEAD", { cwd: REPO }).toString().trim();
const player = (id: string) => readJson<Player>(`${REPO}/gym/family/${id}.json`);
const seatsOf = (r: Roster) => r.recommended ?? (r.deck!.length - (r.center ?? 3));

// ───────────── ledger rows ─────────────
interface Claim { at: string; session: string; unit: string; label: string; seats: number; players: string[]; release?: boolean }
interface GameRow { at: string; session: string; unit: string; label: string; campaign: string; roster: string; draw: string; seeds?: string; night?: "random" | "played"; /** The table clock this game had. */ talkSeconds?: number; /** A skewed game: which team was dealt the strong tier. */ arm?: Arm; rosterKey?: string; dealSeed?: number | null; nightSeed?: number | null; raw?: string; epoch: string; sha?: string; roleKey?: string; deck?: string[]; fingerprint: string | null; valid: boolean; why?: string; winner: string; winningTeam: string | null; pyreWon: boolean | null; teams: string[]; outcome: string; seats: { seat: number; player: string; model: string; /** Exact model id the seat ran on. */ servedModel?: string; dealt: string; held: string; team: string; /** Skewed games: the team when the night ended. */ dawn?: string; won: boolean; votedFor?: unknown; randomVote?: boolean }[]; turns: number; errors: string[]; seconds: number; messages: number }

// ───────────── fold: everything derived ─────────────
/** Outcome of a game as one label: the main winning team, plus "+pyre" when the Pyre also won. */
const outcomeOf = (g: { winningTeam: string | null; pyreWon: boolean | null }) => `${g.winningTeam ?? "nobody"}${g.pyreWon ? "+pyre" : ""}`;
/** Beta/Dirichlet tail by Monte Carlo (cheap, and exact enough for a 0.75 threshold). */
function gammaSample(a: number): number { if (a < 1) return gammaSample(a + 1) * Math.random() ** (1 / a); const d = a - 1 / 3, c = 1 / Math.sqrt(9 * d); for (;;) { let x, v; do { const u1 = Math.random(), u2 = Math.random(); x = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2); v = 1 + c * x; } while (v <= 0); v = v ** 3; const u = Math.random(); if (u < 1 - 0.0331 * x ** 4 || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v; } }
/** Per-team win share posteriors for one draw: p_t ~ Beta(0.5 + wins_t, 0.5 + n - wins_t), each team on its own
 * (shared wins count for both teams, "nobody" wins for none, as docs/design/gym.md defines p_t). Monte Carlo tails. */
function drawPosterior(wins: Record<string, number>, n: number, teams: string[], p: Policy["stop"]) {
  const live = teams.length >= 3 ? p.live3 : p.live, N = 2000;
  const beta = (a: number, b: number) => { const x = gammaSample(a); return x / (x + gammaSample(b)); };
  let pl = 0, pp = 0;
  for (let i = 0; i < N; i++) {
    const sh = teams.map(t => beta(0.5 + (wins[t] ?? 0), 0.5 + n - (wins[t] ?? 0)));
    if (sh.every(x => x >= live)) pl++;
    if (sh.some(x => x >= p.lopsided)) pp++;
  }
  return { pLive: pl / N, pLopsided: pp / N };
}
/** A seat's team as the ledger records it ("Centaur team", "Pyre") in the short form used for winners. */
const teamKey = (t: string) => t.toLowerCase().split(" ")[0];
/** Winners of one game, as short team names (the main team and/or the Pyre). */
const winnersOf = (g: { winningTeam: string | null; pyreWon: boolean | null }) => [...(g.winningTeam && g.winningTeam !== "nobody" ? [g.winningTeam] : []), ...(g.pyreWon ? ["pyre"] : [])];
/** Teams present in a roster's games (any seat on them at the end), always centaur and werewolf. */
const teamsSeen = (rows: GameRow[]) => [...new Set(["centaur", "werewolf", ...rows.flatMap(r => r.seats.map(s => teamKey(s.team ?? "")).filter(t => t === "pyre"))])];
function fold() {
  const p = policy();
  const all = readJsonl<GameRow>(`${HOME}/ledger/games`).map(sound);
  const games = all.filter(isCurrent);
  const claims = readJsonl<Claim>(`${HOME}/ledger/claims`);
  const now = Date.now();
  const done = new Set(all.map(g => g.unit));
  const released = new Set(claims.filter(c => c.release).map(c => `${c.unit}@${c.session}@${c.label}`));
  const open = claims.filter(c => !c.release && !done.has(c.unit) && !released.has(`${c.unit}@${c.session}@${c.label}`) && now - Date.parse(c.at) < p.claimTtlMin * 60_000);
  const byDraw = new Map<string, GameRow[]>();
  // Draws are keyed by seed namespace + draw id; rosters by canonical id across ALL campaigns (census games included).
  for (const g of games) if (g.valid) { const k = drawKey(g); (byDraw.get(k) ?? byDraw.set(k, []).get(k)!).push(g); }
  const byRoster = new Map<string, GameRow[]>();
  for (const g of games) if (g.valid) { const k = canon(g.roster); (byRoster.get(k) ?? byRoster.set(k, []).get(k)!).push(g); }
  const drawState = (ns: string, r: string, d: string) => {
    const rows = byDraw.get(`${ns}/${d}`) ?? [];
    const teams = teamsSeen(byRoster.get(canon(r)) ?? []);
    const counts: Record<string, number> = {};
    for (const g of rows) for (const w of winnersOf(g)) counts[w] = (counts[w] ?? 0) + 1;
    const post = drawPosterior(counts, rows.length, teams, p.stop);
    const max = teams.length >= 3 ? p.stop.maxReplays3 : p.stop.maxReplays;
    const n = rows.length;
    const verdict = n >= max ? "max" : n < p.stop.minReplays ? "open" : post.pLive >= p.stop.confidence ? "live" : post.pLopsided >= p.stop.confidence ? "lopsided" : "open";
    return { n, counts, teams, ...post, verdict, fingerprints: [...new Set(rows.map(g => g.fingerprint))] };
  };
  return { p, all, games, claims, open, byDraw, byRoster, drawState };
}

// ───────────── commands ─────────────
function status() {
  const f = fold(); const c = campaign();
  const lines = [`# Gym status (${new Date().toISOString().slice(0, 16)}Z, epoch ${HARNESS_EPOCH}, campaign ${c.id})`, "", existsSync(`${HOME}/PAUSED`) ? "**PAUSED** (npx tsx sim/gym/cli.ts resume to continue)" : "Running (not paused).", ""];
  const spend = readJsonl<{ tokens: number; seats: number }>(`${HOME}/ledger/spend`);
  const tok = spend.reduce((a, s) => a + s.tokens, 0);
  lines.push(`Spend metered: ${(tok / 1e6).toFixed(1)}M subagent tokens over ${spend.reduce((a, s) => a + s.seats, 0)} seat-games (cap ${(f.p.budget.tokenCap / 1e6).toFixed(0)}M). Games recorded: ${f.games.length} (${f.games.filter(g => !g.valid).length} invalid). Open claims: ${f.open.length}.`, "");
  lines.push("## Rosters", "", "| roster | seats | games | draws settled | live | lopsided | outcome shares | score |", "|---|---|---|---|---|---|---|---|");
  for (const rid of [...c.rosters, ...(c.later ?? [])]) {
    const r = roster(rid); const rows = f.byRoster.get(canon(rid)) ?? [];
    const ds = Array.from({ length: c.draws }, (_, i) => f.drawState(c.seeds ?? c.id, rid, `${rid}/d${i + 1}`));
    const played = ds.filter(d => d.n > 0);
    const settled = ds.filter(d => d.verdict !== "open");
    const share: Record<string, number> = {};
    for (const g of rows) { const w = winnersOf(g); if (!w.length) share.nobody = (share.nobody ?? 0) + 1; for (const t of w) share[t] = (share[t] ?? 0) + 1; }
    const teams = teamsSeen(rows);
    // Score: mean over played draws of P(live) minus mean P(lopsided), times the smallest team's overall share (x teams).
    const mLive = played.length ? played.reduce((a, d) => a + d.pLive, 0) / played.length : 0;
    const mLop = played.length ? played.reduce((a, d) => a + d.pLopsided, 0) / played.length : 0;
    const minShare = rows.length ? Math.min(...teams.map(t => (share[t] ?? 0) / rows.length)) * teams.length : 0;
    lines.push(`| ${rid} | ${seatsOf(r)} | ${rows.length} | ${settled.length}/${c.draws} | ${settled.filter(d => d.verdict === "live").length} | ${settled.filter(d => d.verdict === "lopsided").length} | ${Object.entries(share).map(([k, v]) => `${k} ${v}`).join(", ")} | ${rows.length ? ((mLive - mLop + 1) / 2 * Math.min(1, minShare)).toFixed(2) : "-"} |`);
  }
  lines.push("", "Score = (mean P(live) - mean P(lopsided) + 1)/2 x min(1, smallest team share x number of teams). P(live): every team wins >= " + f.p.stop.live + " of this draw's replays (" + f.p.stop.live3 + " with 3 teams); P(lopsided): one team >= " + f.p.stop.lopsided + "; Dirichlet(0.5) posterior.", "");
  // One fit for both goals (sim/gym/joint.ts): roster balance with players at the family mean, member skill with roster
  // and draw held fixed. Default penalties, no intervals here; run the joint CLI with --cv and --boot for those.
  lines.push("## Joint fit (every game, any campaign)", "", toMarkdown(joint(f.games as unknown as JointRow[])));
  const out = lines.join("\n") + "\n";
  mkdirSync(HOME, { recursive: true }); writeFileSync(`${HOME}/status.md`, out);
  console.log(out);
}

/** Next units for the one queue: depth-first by default (finish started draws), members seated without replacement; settled draws get none. */
function next() {
  const p = policy();
  if (existsSync(`${HOME}/PAUSED`)) { console.log("PAUSED: no new games. (npx tsx sim/gym/cli.ts resume)"); return; }
  if (p.stopNewGamesAt && Date.now() >= Date.parse(p.stopNewGamesAt)) { console.log(`STOP: no new games after ${p.stopNewGamesAt} (gym/policy.json stopNewGamesAt).`); return; }
  const spent = readJsonl<{ tokens: number }>(`${HOME}/ledger/spend`).reduce((a, s) => a + s.tokens, 0);
  if (spent >= p.budget.tokenCap) { console.log(`BUDGET: ${(spent / 1e6).toFixed(1)}M tokens metered, cap ${(p.budget.tokenCap / 1e6).toFixed(0)}M. No new games.`); return; }
  const pin = existsSync(`${HOME}/PIN`) ? readFileSync(`${HOME}/PIN`, "utf8").trim() : "";
  if (pin && pin !== gitSha()) { console.log("PIN MOVED: run `sh sim/gym/worker.sh`, then this command again."); return; }
  let slots = Math.min(Number(flag("slots", "20")), p.maxSlots ?? 20);
  const f = fold(); const c = campaign();
  const family: Player[] = c.members ? c.members.flatMap(m => (c.models ?? ["opus"]).map(model => ({ id: `${m}@${model}`, model, style: "", strategy: "", member: m } as Player))) : c.players!.map(player).filter(x => !x.retired);
  const busy = new Map<string, number>();
  if (c.imported) { console.log(`NOTHING: campaign ${c.id} is imported games only.`); return; }
  const ns = c.seeds ?? c.id, depth = (c.order ?? "depth") === "depth", perBatch = c.perBatch ?? (depth ? 4 : 2);
  // Open claims, by draw (units are <campaign>/<roster>/d<k>/r<n>; the draw key uses the seed namespace).
  for (const cl of f.open) { const d = `${ns}/${cl.unit.split("/").slice(1, 3).join("/")}`; busy.set(d, (busy.get(d) ?? 0) + 1); }
  const cands: { rid: string; draw: string; n: number; room: number; seats: number; /** Games a skewed draw needs. */ want?: number }[] = [];
  for (const rid of [...c.rosters, ...(c.later ?? [])]) {
    const r = roster(rid);
    const isLater = !c.rosters.includes(rid);
    for (let i = 1; i <= c.draws; i++) {
      const draw = `${rid}/d${i}`, st = f.drawState(ns, rid, draw);
      if (st.verdict !== "open") continue;
      const inFlight = busy.get(`${ns}/${draw}`) ?? 0;
      const max = st.teams.length >= 3 ? p.stop.maxReplays3 : p.stop.maxReplays;
      const room = max - st.n - inFlight; if (room <= 0) continue;
      cands.push({ rid, draw, n: st.n + inFlight + (isLater ? 1000 : 0), room, seats: seatsOf(r) });
    }
  }
  // Depth (default): a started draw before a fresh one, most replays first, so draws reach the stop rule and every
  // draw's replays (with different seatings) are paired evidence for player skill. A roster opens its next draw only
  // when its started ones are full or settled. Breadth: fewest replays first. Ties: roster weight, then draw number.
  const dnum = (d: string) => Number(d.split("/d")[1]);
  const later = (x: { n: number }) => (x.n >= 1000 ? 1 : 0);
  cands.sort((a, b) => later(a) - later(b) || (depth ? (b.n % 1000 > 0 ? 1 : 0) - (a.n % 1000 > 0 ? 1 : 0) || b.n - a.n : a.n - b.n) || (c.weight?.[b.rid] ?? 1) - (c.weight?.[a.rid] ?? 1) || dnum(a.draw) - dnum(b.draw));
  const picked: { unit: string; label: string; rid: string; draw: string; r: number; seats: { seat: number; player: Player }[]; arm?: Arm; dawn?: string[] }[] = [];
  const takenDraw = new Map<string, number>();
  const usedUnits = new Set([...f.all.map(g => g.unit), ...f.open.map(c => c.unit)]);
  const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
  const add = (cd: typeof cands[number]) => {
    const k = takenDraw.get(cd.draw) ?? 0;
    if (cd.seats > slots || k >= Math.max(perBatch, cd.want ?? 0) || k >= cd.room) return false;
    let r = (cd.n % 1000) + 1; while (usedUnits.has(`${c.id}/${cd.draw}/r${r}`)) r++;
    const unit = `${c.id}/${cd.draw}/r${r}`; usedUnits.add(unit);
    const label = `${c.id}-${cd.draw.replace(/\//g, "-")}-r${r}-${SESSION.slice(-4)}`;
    // Seats: every game also rates players. "distinct": members without replacement (refilled if seats > members),
    // each seat's model drawn independently, so model and member effects separate within a table.
    let seats: { seat: number; player: Player }[];
    if ((c.seating ?? "distinct") === "distinct" && c.members) {
      const order: string[] = []; while (order.length < cd.seats) order.push(...[...c.members].sort(() => Math.random() - 0.5));
      seats = Array.from({ length: cd.seats }, (_, seat) => { const m = order[seat], model = pick(c.models ?? ["opus"]); return { seat, player: { id: `${m}@${model}`, model, style: "", strategy: "", member: m } as Player }; });
    } else seats = Array.from({ length: cd.seats }, (_, seat) => ({ seat, player: pick(family) }));
    picked.push({ unit, label, rid: cd.rid, draw: cd.draw, r, seats });
    takenDraw.set(cd.draw, k + 1); slots -= cd.seats;
    return true;
  };
  if (c.skew && (c.order !== "explore" || !has("start"))) { console.error("A campaign with `skew` needs order \"explore\" and --start: tiers are dealt when the game reaches dawn."); process.exit(2); }
  /** Games a draw should get: perBatch replays, or once (or `blocks` times) round the teams of a skewed one. */
  const wanted = (r: Roster, draw: string) => {
    if (!isSkewed(c.skew, dnum(draw))) return perBatch;
    const seen = f.byDraw.get(`${ns}/${draw}`)?.find(g => g.seats.every(s => s.dawn)), teams = seen ? armTeams(seen.seats.map(s => s.dawn!)) : teamsOf(r);
    return teams.length > 1 ? teams.length * (c.skew!.blocks ?? 1) : perBatch;
  };
  if (c.order === "explore") {
    const rank: Record<string, number> = existsSync(`${HOME}/predictions-rank.json`) ? readJson(`${HOME}/predictions-rank.json`) : {};
    const probe = c.probe ?? 8, maxGames = c.maxGames ?? 40;
    const st = [...c.rosters, ...(c.later ?? [])].map((rid, i) => {
      const r = roster(rid), rows = f.byRoster.get(canon(rid)) ?? [], teams = teamsOf(r);
      const flying = f.open.filter(cl => cl.unit.split("/")[1] === rid).length;
      return { rid, i, seats: seatsOf(r), n: rows.length + flying, played: rows.length, teams, wins: teams.map(t => rows.filter(g => winnersOf(g).includes(t)).length), later: !c.rosters.includes(rid), goal: c.target?.[rid] ?? probe, weight: c.weight?.[rid] ?? 1 };
    }).filter(x => x.weight > 0);
    /** How balanced one posterior sample of the roster's team shares is: 1 inside every team's fair range, less the further one is out of it. */
    const priors = teamPriors(f.games.filter(g => g.valid) as unknown as BoardGame[]);
    const thompson = (x: typeof st[number]) => { const ps = priors(x.teams as Parameters<typeof priors>[0]), nights = new Set((f.byRoster.get(canon(x.rid)) ?? []).map(g => nightKey(g as unknown as BoardGame))).size; const sh = x.wins.map((w, i) => { const [a0, b0] = belief(ps[i], w, x.played, nights), a = gammaSample(a0), b = gammaSample(b0); return a / (a + b); }); const range = fairRange(roster(x.rid).deck!, x.teams as Parameters<typeof priors>[0]); return x.weight * Math.max(0, 1 - 4 * Math.max(...sh.map((v, i) => Math.max(0, range[i][0] - v, v - range[i][1])))); };
    /** How often the day decides: one posterior sample of the chance that two replays of a night end differently. */
    const flipSample = (rid: string) => { const nights = new Map<string, string[]>(); for (const g of f.byRoster.get(canon(rid)) ?? []) { const k = `${drawKey(g)}/${g.fingerprint}`; (nights.get(k) ?? nights.set(k, []).get(k)!).push(winnersOf(g).join()); } let pairs = 0, flipped = 0; for (const o of nights.values()) for (let i = 1; i < o.length; i++) { pairs++; if (o[i] !== o[0]) flipped++; } const a = gammaSample(18 + flipped), b = gammaSample(22 + pairs - flipped); return a / (a + b); }; // rosters differ little in this
    const drawFor = (x: { rid: string }) => { for (let i = 1; i <= c.draws; i++) { const draw = `${x.rid}/d${i}`, want = wanted(roster(x.rid), draw), have = (f.byDraw.get(`${ns}/${draw}`) ?? []).length + (busy.get(`${ns}/${draw}`) ?? 0) + (takenDraw.get(draw) ?? 0); if (have < want) return { draw, want, have, n: have - (takenDraw.get(draw) ?? 0) }; } return null; };
    const started = (x: { rid: string }) => Number((drawFor(x)?.have ?? 0) > 0);
    // How often the favoured team wins a skewed game, as one posterior sample: high only where the night is open and skill takes it.
    const usual = follows(f.games.filter(g => g.valid) as unknown as SkillGame[]), rate = (usual.won + 6) / (usual.games + 12);
    const followSample = (rid: string) => { const x = follows((f.byRoster.get(canon(rid)) ?? []) as unknown as SkillGame[]), a = gammaSample(FOLLOW_WEIGHT * rate + x.won), b = gammaSample(FOLLOW_WEIGHT * (1 - rate) + x.games - x.won); return a / (a + b); };
    // Which unprobed roster next: early in the list and well predicted, plus chance, because workers that ask at the same
    // moment cannot see each other's claims yet and would otherwise all pick the same games.
    const urge = new Map(st.map(x => [x.rid, x.weight * (rank[x.rid] ?? 0.5) - x.i / st.length + 0.8 * Math.random()]));
    for (let guard = 0; guard < 40 && slots >= 3; guard++) {
      const fits = st.filter(x => x.seats <= slots && x.n < Math.max(maxGames, x.goal));
      const fresh = fits.filter(x => x.n < x.goal).sort((a, b) => Number(a.later) - Number(b.later) || started(b) - started(a) || urge.get(b.rid)! - urge.get(a.rid)!);
      if (Math.random() < 0.3) fresh.sort((a, b) => Number(a.later) - Number(b.later) || urge.get(b.rid)! - urge.get(a.rid)!);
      const known = fits.filter(x => x.n >= x.goal && x.played >= probe / 2);
      const x = fresh.length && (!known.length || Math.random() < 1 - 0.6 * known.length / st.length) ? fresh[0] : known.map(y => ({ y, v: thompson(y) * (c.skew ? followSample(y.rid) : flipSample(y.rid)) })).sort((a, b) => b.v - a.v)[0]?.y ?? fresh[0];
      if (!x) break;
      const d = drawFor(x); if (!d) { x.n = Infinity; continue; }
      if (!add({ rid: x.rid, draw: d.draw, n: d.n, want: d.want, room: d.want - d.n, seats: x.seats })) break;
      x.n++;
    }
  }
  else if (depth) { for (const cd of cands) { while (slots >= 3 && add(cd)); if (slots < 3) break; } }
  else for (let pass = 0; pass < perBatch && slots >= 3; pass++) for (const cd of cands) { if ((takenDraw.get(cd.draw) ?? 0) === pass) add(cd); if (slots < 3) break; }
  if (!picked.length) { console.log("NOTHING: every draw of the campaign is settled or claimed."); return; }
  mkdirSync(`${HOME}/specs`, { recursive: true }); mkdirSync(RUNS, { recursive: true }); mkdirSync(QUEUE, { recursive: true });
  const metas: (() => void)[] = [];
  const prompts: { label: string; seat: number; player: string; model: string; prompt: string }[] = [];
  for (const u of picked) {
    const r = roster(u.rid); const d = Number(u.draw.split("/d")[1]);
    const seed = hash(`${ns}/${u.draw}`);
    const night = isSkewed(c.skew, d) ? "random" : c.night ?? "random", talkSeconds = c.talkSeconds?.[hash(`talk/${u.draw}`) % c.talkSeconds.length];
    const game = { label: u.label, ...(r.recommended ? { recommended: r.recommended } : { deck: r.deck, center: r.center ?? 3 }), rules: r.rules ?? {}, ...(r.mustDeal ? { mustDeal: r.mustDeal } : {}), playtest: true, timers: p.timers, ...(talkSeconds ? { talkSeconds } : {}), scenario: { dealSeed: seed, seed: seed + d, ...(night === "random" ? { night: "random" } : {}) }, note: `gym ${u.unit}`, ...(u.seats[0].player.member ? { players: u.seats.map(s => s.player.member!) } : {}) };
    const spec = `${HOME}/specs/${u.label}.json`;
    writeFileSync(spec, JSON.stringify({ games: [game] }, null, 1));
    append("claims", { unit: u.unit, label: u.label, seats: u.seats.length, players: u.seats.map(s => (isSkewed(c.skew, d) ? s.player.member! : s.player.id)) });
    metas.push(() => writeFileSync(`${RUNS}/${u.label}.meta.json`, JSON.stringify({ unit: u.unit, campaign: c.id, seeds: ns, night, roster: u.rid, draw: u.draw, players: u.seats.map(s => ({ seat: s.seat, player: s.player.id, model: s.player.model })), ...(u.arm ? { arm: u.arm } : {}), ...(u.dawn ? { dawn: u.dawn } : {}) })));
    if (has("start")) {
      const log = `${RUNS}/${u.label}.log`;
      const child = spawn("sh", ["-c", `npx tsx sim/ai-runner.ts games '${spec}' --out '${RUNS}' --brain agent --queue '${QUEUE}' --budget '/tmp/gym-budget-${u.label}.json' > '${log}' 2>&1`], { cwd: REPO, detached: true, stdio: "ignore" });
      child.unref();
    }
  }
  dealByTeam(picked.filter(u => isSkewed(c.skew, Number(u.draw.split("/d")[1]))), c, u => (f.byDraw.get(`${ns}/${u.draw}`) ?? []).flatMap(g => (g.arm ? [g.arm.team] : [])));
  metas.forEach(write => write());
  mkdirSync(`${QUEUE}/briefs`, { recursive: true });
  for (const u of picked) {
    for (const s of u.seats) { const brief = `${QUEUE}/briefs/${u.label}-${s.seat}.md`; writeFileSync(brief, seatPrompt(u.label, s.seat, s.player)); prompts.push({ label: u.label, seat: s.seat, player: s.player.id, model: s.player.model, prompt: `Play one seat of a test game: run \`cat ${brief}\` and follow it exactly. Final reply: "done".` }); }
  }
  writeFileSync(`${HOME}/specs/batch-${SESSION}-latest.json`, JSON.stringify(prompts, null, 1));
  console.log(`${picked.length} game(s), ${prompts.length} seats. Launch ONE subagent per line below, all in one message (model, then prompt):`);
  for (const x of prompts) console.log(`${x.model}\t${x.prompt}`);
}
/** Skewed games, already started: waits until each one's night is over (a few seconds: nobody plans it), then favours one
 * team as it stands at dawn. A game that shows no dawn, or only one team, keeps its mixed tiers and carries no arm. */
function dealByTeam(games: { label: string; draw: string; r: number; seats: { seat: number; player: Player }[]; arm?: Arm; dawn?: string[] }[], c: Campaign, before: (u: { draw: string }) => string[]) {
  const until = Date.now() + 60_000, waiting = new Set(games);
  while (waiting.size && Date.now() < until) {
    execSync("sleep 1");
    for (const u of waiting) {
      const code = `${QUEUE}/${u.label}.code`; if (!existsSync(code)) continue;
      let dawn: string[] | null = null; try { dawn = dawnTeams(readFileSync(code, "utf8").trim(), REPO); } catch { /* the backend is busy: ask again */ }
      if (dawn) { u.dawn = dawn; waiting.delete(u); }
    }
  }
  for (const u of waiting) console.error(`${u.label}: no dawn within a minute, played with mixed tiers`);
  for (const u of games) {
    const teams = armTeams(u.dawn ?? []); if (!teams.length) continue;
    const [strong, weak] = pairOf(c.skew!, Number(u.draw.split("/d")[1]));
    u.arm = { team: nextArm(teams, [...before(u), ...games.flatMap(o => (o !== u && o.draw === u.draw && o.arm ? [o.arm.team] : []))], u.r), strong, weak };
    tiersFor(u.dawn!, u.arm).forEach((model, i) => { const p = u.seats[i].player; u.seats[i].player = { ...p, model, id: `${p.member}@${model}` }; });
  }
}
/** The teams a roster can seat: Centaurs, Werewolves, and the Pyre when its deck holds a Pyre card. */
const teamsOf = (r: Roster) => ["centaur", "werewolf", "pyre"].filter(t => t === "centaur" || (r.deck ?? []).some(id => ROLE[id as keyof typeof ROLE]?.team === t));
const hash = (s: string) => { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return (h >>> 0) % 1_000_000; };

/** What one seat subagent is told: the loop, fair-play rules, and its player's strategy (the family member). */
function seatPrompt(label: string, seat: number, pl: Player) {
  const me = `npx tsx sim/seat.ts ${QUEUE} ${label} ${seat}`;
  return `You are one player in a game of Centaur Werewolf, a one-night hidden-role game. You play seat ${seat} of game ${label} through ONE command, always run from /home/user/Centaur-Werewolf with Bash (timeout 120000):

  ${me}

It waits for your turn and prints it. To answer a turn, run the same command with your ONE JSON object on its standard input; it sends the answer, waits for your next turn and prints that:

  ${me} <<'JSON'
  {"notes": "...", ...}
  JSON

Before the first turn, once: echo <your exact model id, as your environment notes name it> > ${QUEUE}/briefs/${label}-${seat}.model
"Run the same command again" or a turn that comes in parts: run it again without an answer. "GAME OVER": stop and reply with just "done". Only GAME OVER ends the game, often after 20 minutes or more. Never stop before it, however quiet it is: a game that one player leaves is thrown away. Answer promptly and write nothing between commands.

Fair play, strict: know only what that command prints for you. Never list, open, search or write any file, and use no other command and no other tool. Never message anyone, even after the game. Play to win for the team of the card you hold.

${pl.member ? "" : `Your playing style (player "${pl.id}"): ${pl.style}\n${pl.strategy}\n`}`;
}

/** The exact model id a seat ran on, as the seat itself wrote it down (its brief asks; the Agent tool only knows
 * aliases such as "opus", and a cloud session cannot read its subagents' transcripts). */
const servedModel = (label: string, seat: number) => { const f = `${QUEUE}/briefs/${label}-${seat}.model`; return existsSync(f) ? /claude-[\w.-]+/.exec(readFileSync(f, "utf8"))?.[0] : undefined; };

/** Reads finished runs, appends one ledger row per game, releases claims of runs that died. */
function record() {
  if (!existsSync(RUNS)) return console.log("no runs");
  const f = fold(); const seen = new Set(f.all.map(g => g.label));
  const sha = gitSha();
  let n = 0;
  for (const m of readdirSync(RUNS).filter(x => x.endsWith(".meta.json"))) {
    const label = m.slice(0, -10); if (seen.has(label)) continue;
    const meta = readJson<{ unit: string; campaign: string; seeds?: string; night?: "random" | "played"; roster: string; draw: string; players: { seat: number; player: string; model: string }[]; arm?: Arm; dawn?: string[] }>(`${RUNS}/${m}`);
    const gf = `${RUNS}/${label}/game.json`;
    if (!existsSync(gf)) {
      const claim = f.claims.find(c => c.label === label);
      const alive = (() => { try { return execSync(`pgrep -f "specs/${label}.json"`).toString().trim().length > 0; } catch { return false; } })();
      if (!alive && claim && !has("keep")) { append("claims", { unit: meta.unit, label, seats: 0, players: [], release: true }); console.log(`released (no result, runner gone): ${label}`); unlinkSync(`${RUNS}/${m}`); }
      continue;
    }
    const g = readJson<any>(gf);
    const prior = (meta.night ?? "random") === "random" ? f.byDraw.get(`${meta.seeds ?? meta.campaign}/${meta.draw}`)?.find(x => x.sha === sha)?.fingerprint : undefined;
    const answered = (g.turns ?? 0) - g.errors.length;
    const missing = g.errors.filter((e: string) => /no answer|deadline/.test(e)).length;
    let why = "";
    if (!g.winningTeam && !/win/i.test(g.winner)) why = "no result";
    else if (prior && g.fingerprint && prior !== g.fingerprint) why = `fingerprint ${g.fingerprint} differs from the draw's ${prior}`;
    else if (missing > Math.max(2, answered * 0.15)) why = `${missing} turns unanswered`;
    const teams = [...new Set(g.seatsResult.map((s: any) => s.team).filter(Boolean))] as string[];
    const row: Omit<GameRow, "at" | "session"> = {
      unit: meta.unit, label, campaign: meta.campaign, roster: meta.roster, draw: meta.draw, seeds: meta.seeds ?? meta.campaign, night: meta.night ?? "random", ...(g.talkSeconds ? { talkSeconds: g.talkSeconds } : {}), ...(meta.arm ? { arm: meta.arm } : {}), rosterKey: rosterKeyOf(g), dealSeed: g.dealSeed, nightSeed: g.nightSeed, raw: `runs/${SESSION}/${label}`, epoch: HARNESS_EPOCH, sha, roleKey: roleKey(g.deck), deck: g.deck, fingerprint: g.fingerprint, valid: !why, ...(why ? { why } : {}),
      winner: g.winner, winningTeam: g.winningTeam, pyreWon: g.pyreWon, teams: g.pyreWon || teams.includes("pyre") ? [...new Set([...teams.filter(t => t !== "nobody"), "pyre"])] : teams.filter(t => t !== "nobody"), outcome: outcomeOf(g),
      seats: g.seatsResult.map((s: any) => { const pm = meta.players.find(x => x.seat === s.seat) ?? { player: "?", model: "?" }; return { seat: s.seat, player: pm.player, model: pm.model, servedModel: servedModel(label, s.seat), dealt: s.dealt, held: s.held, team: s.team, ...(meta.dawn ? { dawn: meta.dawn[s.seat] } : {}), won: !!s.won, votedFor: s.votedFor, randomVote: s.randomVote }; }),
      turns: g.turns, errors: g.errors, seconds: g.seconds, messages: g.messages,
    };
    append("games", row); n++;
    // Keep the raw game where every session can read it (containers are ephemeral).
    const keep = `${HOME}/runs/${SESSION}/${label}`; mkdirSync(keep, { recursive: true });
    for (const fn of ["game.json", "requests.jsonl", "result.json", "gamelog.jsonl"]) if (existsSync(`${RUNS}/${label}/${fn}`)) writeFileSync(`${keep}/${fn}`, readFileSync(`${RUNS}/${label}/${fn}`));
    console.log(`${label}: ${row.outcome}${why ? ` INVALID (${why})` : ""}`);
  }
  console.log(`${n} game(s) recorded.`);
}

/** Deck (sorted), centre count, full rules and required cards of a played game: two games with the same key used the same roster. */
function rosterKeyOf(g: { deck: string[]; center: number; rules: Record<string, unknown>; mustDeal?: Record<string, string[]> }) {
  const rules = Object.fromEntries(Object.entries(g.rules ?? {}).sort(([a], [b]) => a.localeCompare(b)));
  let h = 2166136261; for (const ch of `${[...g.deck].sort().join(",")}|${g.center}|${JSON.stringify(rules)}${g.mustDeal ? `|${JSON.stringify(g.mustDeal)}` : ""}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Appends ledger rows for games played outside the gym queue (one folder per game with game.json, as the runner writes
 * them), so they count for both goals. The roster is matched by deck + rules against games the gym already recorded.
 * Idempotent: games whose label is already in the ledger are skipped. Night "played" unless the game used a random night. */
function importDir() {
  const dir = resolve(flag("dir") ?? ""); const camp = flag("campaign");
  if (!camp || !existsSync(dir)) { console.error("usage: import --dir DIR --campaign ID"); process.exit(2); }
  const f = fold(); const seen = new Set(f.games.map(g => g.label));
  const keyToRoster = new Map<string, string>();
  for (const g of f.games) {
    const raw = `${HOME}/${g.raw ?? `runs/${g.session}/${g.label}`}/game.json`;
    if (existsSync(raw)) { const k = rosterKeyOf(readJson<any>(raw)); if (!keyToRoster.has(k) || !/^rec/.test(canon(g.roster))) keyToRoster.set(k, canon(g.roster)); }
  }
  const rel = dir.startsWith(HOME + "/") ? dir.slice(HOME.length + 1) : dir;
  let n = 0;
  for (const d of readdirSync(dir).sort()) {
    const gf = `${dir}/${d}/game.json`; if (!existsSync(gf)) continue;
    const label = `${camp}-${d}`; if (seen.has(label)) continue;
    const g = readJson<any>(gf);
    const key = rosterKeyOf(g); const rid = keyToRoster.get(key) ?? `key-${key}`;
    const random = /random/.test(JSON.stringify(g.byKind ?? {})) || !(g.byKind?.plan?.n);
    const night: "random" | "played" = random ? "random" : "played";
    const answered = (g.turns ?? 0) - g.errors.length, missing = g.errors.filter((e: string) => /no answer|deadline/.test(e)).length;
    const why = !g.winningTeam && !/win/i.test(g.winner) ? "no result" : missing > Math.max(2, answered * 0.15) ? `${missing} turns unanswered` : "";
    const teams = [...new Set(g.seatsResult.map((s: any) => s.team).filter(Boolean))] as string[];
    const row: Omit<GameRow, "at" | "session"> = {
      unit: `${camp}/${d}`, label, campaign: camp, roster: rid, draw: `${rid}/deal${g.dealSeed}${night === "random" ? `-night${g.nightSeed}` : ""}`, seeds: camp, night, rosterKey: key, dealSeed: g.dealSeed, nightSeed: g.nightSeed, raw: `${rel}/${d}`, epoch: HARNESS_EPOCH,
      fingerprint: g.fingerprint, valid: !why, ...(why ? { why } : {}), winner: g.winner, winningTeam: g.winningTeam, pyreWon: g.pyreWon,
      teams: g.pyreWon || teams.includes("pyre") ? [...new Set([...teams.filter(t => t !== "nobody"), "pyre"])] : teams.filter(t => t !== "nobody"), outcome: outcomeOf(g),
      seats: g.seatsResult.map((s: any) => ({ seat: s.seat, player: `${s.player ?? g.players?.[s.seat % g.players.length] ?? "?"}@${g.model ?? "opus"}`, model: g.model ?? "opus", dealt: s.dealt, held: s.held, team: s.team, won: !!s.won, votedFor: s.votedFor, randomVote: s.randomVote })),
      turns: g.turns, errors: g.errors, seconds: g.seconds, messages: g.messages,
    };
    append("games", row); n++;
  }
  console.log(`${n} game(s) imported into campaign ${camp}.`);
}

const cmd = argv[0];
if (cmd === "status" || cmd === "report") status();
else if (cmd === "next") next();
else if (cmd === "record") record();
else if (cmd === "import") importDir();
else if (cmd === "spend") { append("spend", { tokens: Number(flag("tokens", "0")), seats: Number(flag("seats", "0")), note: flag("note") ?? null }); console.log("metered"); }
else if (cmd === "pause") { mkdirSync(HOME, { recursive: true }); writeFileSync(`${HOME}/PAUSED`, `${new Date().toISOString()} ${flag("why") ?? ""}\n`); append("control", { pause: true }); console.log("paused"); }
else if (cmd === "resume") { if (existsSync(`${HOME}/PAUSED`)) unlinkSync(`${HOME}/PAUSED`); append("control", { pause: false }); console.log("resumed"); }
else { console.error("usage: npx tsx sim/gym/cli.ts status|next --slots N [--start]|record|spend --tokens N --seats K|report|pause|resume"); process.exit(2); }
