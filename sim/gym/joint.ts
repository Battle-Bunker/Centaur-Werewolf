/**
 * One model for both gym goals (docs/design/gym.md section 2.3, docs/design/ai-family.md section 4): every valid
 * ledger game, whatever campaign queued it, is evidence about the roster, the draw and the players in its seats.
 *
 * One row per (game, team present at the end). y = that team won (the Pyre can win beside a main team).
 *
 *   logit P(team t wins game g) = base[t] + roster[r, t] + draw[d, t]
 *                                 + mean over own seats of S(seat) - mean over other teams' seats of S(seat)
 *   S(seat) = skill[member] + side[member, side of seat] + model[model]
 *
 * All terms except base[t] carry a ridge (zero-mean normal) penalty, so a roster, draw or member with few games stays
 * near zero and nothing is confounded by who happened to sit where: roster effects are read with players held at the
 * family mean, and member skill is read against the same roster and draw. Fit by penalised Newton (IRLS); the
 * penalties are picked by game-grouped cross-validation and intervals come from a bootstrap over games.
 *
 *   npx tsx sim/gym/joint.ts [--home DIR] [--out FILE.md] [--json FILE.json] [--boot 100] [--cv 5]
 *
 * Reads $GYM_HOME/ledger/games/*.jsonl (gym games and imported census games alike).
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const REPO = resolve(new URL("../..", import.meta.url).pathname);

export interface Seat { seat: number; player: string; model: string; team: string; won: boolean }
export interface Row { label: string; campaign: string; roster: string; draw: string; seeds?: string; night?: string; epoch: string; valid: boolean; winningTeam: string | null; pyreWon: boolean | null; seats: Seat[] }
export interface Lambdas { roster: number; draw: number; skill: number; side: number; model: number }
export const DEFAULT_LAMBDAS: Lambdas = { roster: 1, draw: 2, skill: 4, side: 8, model: 2 };

const teamKey = (t: string) => (t ?? "").toLowerCase().split(" ")[0];
const winnersOf = (g: { winningTeam: string | null; pyreWon: boolean | null }) => [...(g.winningTeam && g.winningTeam !== "nobody" ? [g.winningTeam] : []), ...(g.pyreWon ? ["pyre"] : [])];
/** "sphinx@opus" -> sphinx; seat-prompt players of campaign c1 ("opus-plain") are members of their own. */
export const memberOf = (s: Seat) => s.player.split("@")[0];
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export function readLedger(home: string): Row[] {
  const dir = `${home}/ledger/games`;
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter(f => f.endsWith(".jsonl")).flatMap(f => readFileSync(`${dir}/${f}`, "utf8").split("\n").filter(Boolean).flatMap(l => { try { return [JSON.parse(l) as Row]; } catch { return []; } }));
}

/** A roster's canonical id: gym/rosters/<id>.json may say `sameAs` (rec5 was the LP5 deck and rules on 9 Dec). */
const canonCache = new Map<string, string>();
export function canon(id: string): string {
  if (canonCache.has(id)) return canonCache.get(id)!;
  const f = `${REPO}/gym/rosters/${id}.json`;
  let out = id;
  if (existsSync(f)) { try { const r = JSON.parse(readFileSync(f, "utf8")); if (r.sameAs) out = canon(r.sameAs); } catch { /* keep id */ } }
  canonCache.set(id, out); return out;
}
/** Draws are keyed by seed namespace (old rows: their campaign) and draw id, so a later campaign can continue them. */
export const drawKey = (g: Row) => `${g.seeds ?? g.campaign}/${g.draw}`;

// ───────────── design ─────────────
interface Design { n: number; p: number; idx: Map<string, number>; pen: number[]; rows: { game: number; y: number; cols: number[]; vals: number[] }[]; games: Row[] }

function design(games: Row[], lam: Lambdas): Design {
  const idx = new Map<string, number>(); const pen: number[] = [];
  const col = (k: string, l: number) => { let i = idx.get(k); if (i === undefined) { i = idx.size; idx.set(k, i); pen.push(l); } return i; };
  const rows: Design["rows"] = [];
  games.forEach((g, gi) => {
    const win = new Set(winnersOf(g));
    const r = canon(g.roster), d = drawKey(g);
    const teams = [...new Set(g.seats.map(s => teamKey(s.team)).filter(t => t && t !== "nobody"))];
    for (const t of teams) {
      const acc = new Map<number, number>();
      const add = (c: number, v: number) => acc.set(c, (acc.get(c) ?? 0) + v);
      add(col(`base:${t}`, 1e-4), 1);
      add(col(`roster:${r}:${t}`, lam.roster), 1);
      add(col(`draw:${d}:${t}`, lam.draw), 1);
      const own = g.seats.filter(s => teamKey(s.team) === t), opp = g.seats.filter(s => teamKey(s.team) !== t);
      for (const [set, w] of [[own, 1 / Math.max(1, own.length)], [opp, -1 / Math.max(1, opp.length)]] as const) for (const s of set) {
        const m = memberOf(s), side = teamKey(s.team);
        add(col(`skill:${m}`, lam.skill), w);
        add(col(`side:${m}:${side}`, lam.side), w);
        add(col(`model:${s.model}`, lam.model), w);
      }
      rows.push({ game: gi, y: win.has(t) ? 1 : 0, cols: [...acc.keys()], vals: [...acc.values()] });
    }
  });
  return { n: rows.length, p: idx.size, idx, pen, rows, games };
}

/** Solve A x = b for symmetric positive definite A (dense Cholesky, in place on a copy). */
function cholSolve(A: Float64Array, b: Float64Array, p: number): Float64Array {
  const L = new Float64Array(A);
  for (let j = 0; j < p; j++) {
    let s = L[j * p + j];
    for (let k = 0; k < j; k++) s -= L[j * p + k] ** 2;
    const d = Math.sqrt(Math.max(s, 1e-12)); L[j * p + j] = d;
    for (let i = j + 1; i < p; i++) { let t = L[i * p + j]; for (let k = 0; k < j; k++) t -= L[i * p + k] * L[j * p + k]; L[i * p + j] = t / d; }
  }
  const y = new Float64Array(p);
  for (let i = 0; i < p; i++) { let t = b[i]; for (let k = 0; k < i; k++) t -= L[i * p + k] * y[k]; y[i] = t / L[i * p + i]; }
  const x = new Float64Array(p);
  for (let i = p - 1; i >= 0; i--) { let t = y[i]; for (let k = i + 1; k < p; k++) t -= L[k * p + i] * x[k]; x[i] = t / L[i * p + i]; }
  return x;
}

/** Penalised logistic regression by Newton steps. `weights` per game (bootstrap counts); 0 leaves a game out. */
function fitDesign(D: Design, weights?: number[], start?: Float64Array): Float64Array {
  const p = D.p; let beta = start ? new Float64Array(start) : new Float64Array(p);
  for (let it = 0; it < 30; it++) {
    const H = new Float64Array(p * p), g = new Float64Array(p);
    for (let j = 0; j < p; j++) { H[j * p + j] = D.pen[j]; g[j] = -D.pen[j] * beta[j]; }
    for (const r of D.rows) {
      const w = weights ? weights[r.game] : 1; if (!w) continue;
      let eta = 0; for (let k = 0; k < r.cols.length; k++) eta += beta[r.cols[k]] * r.vals[k];
      const mu = sigmoid(eta), v = w * mu * (1 - mu), res = w * (r.y - mu);
      for (let a = 0; a < r.cols.length; a++) {
        const ca = r.cols[a], xa = r.vals[a]; g[ca] += res * xa;
        for (let b = 0; b < r.cols.length; b++) H[ca * p + r.cols[b]] += v * xa * r.vals[b];
      }
    }
    const step = cholSolve(H, g, p);
    let mx = 0; for (let j = 0; j < p; j++) { beta[j] += step[j]; mx = Math.max(mx, Math.abs(step[j])); }
    if (mx < 1e-6) break;
  }
  return beta;
}

function logLoss(D: Design, beta: Float64Array, games: Set<number>) {
  let ll = 0, n = 0;
  for (const r of D.rows) { if (!games.has(r.game)) continue; let eta = 0; for (let k = 0; k < r.cols.length; k++) eta += beta[r.cols[k]] * r.vals[k]; const mu = Math.min(1 - 1e-9, Math.max(1e-9, sigmoid(eta))); ll -= r.y ? Math.log(mu) : Math.log(1 - mu); n++; }
  return { ll, n };
}

/** Deterministic PRNG so reports reproduce. */
const rng = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);

/** Game-grouped k-fold cross-validated log loss per team-row, for one set of penalties. Folds keep a draw's replays together. */
export function cvLoss(games: Row[], lam: Lambdas, k = 5) {
  const D = design(games, lam);
  const draws = [...new Set(games.map(drawKey))]; const r = rng(7); const fold = new Map(draws.map(d => [d, Math.floor(r() * k)]));
  let ll = 0, n = 0;
  for (let f = 0; f < k; f++) {
    const w = games.map(g => (fold.get(drawKey(g)) === f ? 0 : 1));
    const beta = fitDesign(D, w);
    const test = new Set(games.flatMap((g, i) => (w[i] ? [] : [i])));
    const x = logLoss(D, beta, test); ll += x.ll; n += x.n;
  }
  return ll / n;
}

export interface JointResult {
  lambdas: Lambdas; games: number; teamRows: number; params: number;
  base: Record<string, number>;
  rosters: { roster: string; games: number; draws: number; byTeam: Record<string, { observed: number; adjusted: number; typical: number; lo?: number; hi?: number }>; drawSd: number; lopsidedDraws: number; liveDraws: number; skew: number }[];
  members: { member: string; seats: number; skill: number; lo?: number; hi?: number; sides: Record<string, { seats: number; value: number; lo?: number; hi?: number }>; pts: number }[];
  models: Record<string, { seats: number; value: number; lo?: number; hi?: number }>;
  note?: string;
}

/** Fit once and summarise. Roster numbers are model predictions with every player term at zero (the family mean). */
export function joint(all: Row[], lam: Lambdas = DEFAULT_LAMBDAS, boot = 0): JointResult {
  const games = all.filter(g => g.valid && g.seats?.length);
  const D = design(games, lam);
  const beta = fitDesign(D);
  const get = (b: Float64Array, k: string) => { const i = D.idx.get(k); return i === undefined ? 0 : b[i]; };
  const teams = ["centaur", "werewolf", "pyre"];
  const rosterIds = [...new Set(games.map(g => canon(g.roster)))];
  const summarise = (b: Float64Array) => {
    const ros: Record<string, Record<string, { adjusted: number; typical: number }>> = {};
    for (const r of rosterIds) {
      const gs = games.filter(g => canon(g.roster) === r);
      const present = teams.filter(t => D.idx.has(`roster:${r}:${t}`));
      const draws = [...new Set(gs.map(drawKey))];
      ros[r] = {};
      for (const t of present) {
        const lin = get(b, `base:${t}`) + get(b, `roster:${r}:${t}`);
        // adjusted: averaged over this roster's draws (each draw once, weighted by its games); typical: at draw effect 0.
        const ws = draws.map(d => gs.filter(g => drawKey(g) === d).length);
        const adj = draws.reduce((a, d, i) => a + ws[i] * sigmoid(lin + get(b, `draw:${d}:${t}`)), 0) / gs.length;
        ros[r][t] = { adjusted: adj, typical: sigmoid(lin) };
      }
    }
    const mem: Record<string, number> = {}; const side: Record<string, number> = {}; const mod: Record<string, number> = {};
    for (const k of D.idx.keys()) {
      if (k.startsWith("skill:")) mem[k.slice(6)] = get(b, k);
      if (k.startsWith("side:")) side[k.slice(5)] = get(b, k);
      if (k.startsWith("model:")) mod[k.slice(6)] = get(b, k);
    }
    return { ros, mem, side, mod };
  };
  const point = summarise(beta);
  // Bootstrap over games (resample whole games, refit from the point estimate).
  const bs: ReturnType<typeof summarise>[] = [];
  const r = rng(11);
  for (let i = 0; i < boot; i++) {
    const w = new Array(games.length).fill(0); for (let j = 0; j < games.length; j++) w[Math.floor(r() * games.length)]++;
    bs.push(summarise(fitDesign(D, w, beta)));
  }
  const q = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))]; };
  const ci = (f: (s: ReturnType<typeof summarise>) => number | undefined) => { if (!bs.length) return {}; const xs = bs.map(f).filter((x): x is number => x !== undefined); return xs.length ? { lo: q(xs, 0.05), hi: q(xs, 0.95) } : {}; };

  const rosters: JointResult["rosters"] = rosterIds.map(rid => {
    const gs = games.filter(g => canon(g.roster) === rid);
    const draws = [...new Set(gs.map(drawKey))];
    const present = Object.keys(point.ros[rid]);
    const byTeam: JointResult["rosters"][number]["byTeam"] = {};
    for (const t of present) byTeam[t] = { observed: gs.filter(g => winnersOf(g).includes(t)).length / gs.length, ...point.ros[rid][t], ...ci(s => s.ros[rid]?.[t]?.adjusted) };
    // Per-draw predicted shares (players at zero), from the shrunken draw effects: a lower bound on draw spread.
    const live = present.length >= 3 ? 0.15 : 0.2;
    let lop = 0, liv = 0, ss = 0, nd = 0;
    for (const d of draws) {
      const sh = present.map(t => sigmoid(get(beta, `base:${t}`) + get(beta, `roster:${rid}:${t}`) + get(beta, `draw:${d}:${t}`)));
      if (sh.some(x => x >= 0.8)) lop++;
      if (sh.every(x => x >= live)) liv++;
      for (const t of present) { ss += get(beta, `draw:${d}:${t}`) ** 2; nd++; }
    }
    const sh = present.map(t => byTeam[t].adjusted);
    return { roster: rid, games: gs.length, draws: draws.length, byTeam, drawSd: Math.sqrt(ss / Math.max(1, nd)), lopsidedDraws: lop / draws.length, liveDraws: liv / draws.length, skew: Math.max(...sh) - Math.min(...sh) };
  }).sort((a, b) => a.skew - b.skew);

  // Seat counts and an approximate per-seat effect in win points: d p / d S for this member's actual seatings.
  const seatsBy: Record<string, number> = {}, sideSeats: Record<string, number> = {}, modelSeats: Record<string, number> = {}, ptsBy: Record<string, number> = {};
  for (const g of games) for (const s of g.seats) {
    const m = memberOf(s), sd = teamKey(s.team);
    seatsBy[m] = (seatsBy[m] ?? 0) + 1; sideSeats[`${m}:${sd}`] = (sideSeats[`${m}:${sd}`] ?? 0) + 1; modelSeats[s.model] = (modelSeats[s.model] ?? 0) + 1;
    const own = g.seats.filter(x => teamKey(x.team) === sd).length, opp = g.seats.length - own;
    ptsBy[m] = (ptsBy[m] ?? 0) + 25 * (1 / own + (opp ? 1 / opp : 0));
  }
  const members: JointResult["members"] = Object.keys(point.mem).map(m => {
    const sides: JointResult["members"][number]["sides"] = {};
    for (const t of teams) if (sideSeats[`${m}:${t}`]) sides[t] = { seats: sideSeats[`${m}:${t}`], value: point.mem[m] + (point.side[`${m}:${t}`] ?? 0), ...ci(s => s.mem[m] + (s.side[`${m}:${t}`] ?? 0)) };
    // Headline: skill plus the side terms weighted by how often the member was dealt each side.
    const head = (s: ReturnType<typeof summarise>) => s.mem[m] + Object.keys(sides).reduce((a, t) => a + (sideSeats[`${m}:${t}`] / seatsBy[m]) * (s.side[`${m}:${t}`] ?? 0), 0);
    const v = head(point);
    return { member: m, seats: seatsBy[m], skill: v, ...ci(head), sides, pts: v * ptsBy[m] / seatsBy[m] };
  }).sort((a, b) => b.skill - a.skill);
  const models: JointResult["models"] = {};
  for (const k of Object.keys(point.mod)) models[k] = { seats: modelSeats[k], value: point.mod[k], ...ci(s => s.mod[k]) };
  const base: Record<string, number> = {}; for (const t of teams) base[t] = get(beta, `base:${t}`);
  return { lambdas: lam, games: games.length, teamRows: D.n, params: D.p, base, rosters, members, models };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const ci = (x: { lo?: number; hi?: number }, f: (n: number) => string) => (x.lo === undefined ? "" : ` (${f(x.lo!)} to ${f(x.hi!)})`);
const lg = (x: number) => (x >= 0 ? "+" : "") + x.toFixed(2);

export function toMarkdown(j: JointResult) {
  const L: string[] = [];
  const pen = (x: number) => (x >= 1e5 ? "off" : String(x));
  L.push(`Joint fit over ${j.games} valid games (${j.teamRows} team rows, ${j.params} parameters). Ridge penalties: roster ${pen(j.lambdas.roster)}, draw ${pen(j.lambdas.draw)}, member ${pen(j.lambdas.skill)}, member-by-side ${pen(j.lambdas.side)}, model ${pen(j.lambdas.model)}.`, "");
  if (j.note) L.push(j.note, "");
  L.push("### Rosters, players factored out", "", "Win share per team: observed, then adjusted (model prediction on the same draws with every player at the family mean, 90% bootstrap interval when run with --boot). Lopsided/live draws: share of the roster's draws whose fitted shares have one team >= 80% / every team >= 20% (15% with three teams); draw effects are shrunk, so these understate the spread.", "",
    "| roster | games | draws | Centaur obs / adj | Werewolf obs / adj | Pyre obs / adj | skew | draw SD | lopsided draws | live draws |", "|---|---|---|---|---|---|---|---|---|---|");
  for (const r of j.rosters) {
    const cell = (t: string) => r.byTeam[t] ? `${pct(r.byTeam[t].observed)} / ${pct(r.byTeam[t].adjusted)}${ci(r.byTeam[t], pct)}` : "-";
    L.push(`| ${r.roster} | ${r.games} | ${r.draws} | ${cell("centaur")} | ${cell("werewolf")} | ${cell("pyre")} | ${pct(r.skew)} | ${r.drawSd.toFixed(2)} | ${pct(r.lopsidedDraws)} | ${pct(r.liveDraws)} |`);
  }
  L.push("", "Skew = largest minus smallest adjusted team share (lower is more balanced).", "");
  L.push("### Players, roster and draw factored out", "", "Skill in logits of team strength: a team whose seats all have skill +0.4 beats an otherwise equal team as if it had +0.4 logits more (about +10 points near 50%). Pts = the member's average effect on its own team's win chance per seat it took. Side values are skill plus the side term.", "",
    "| member | seats | skill | pts/seat | as Centaur | as Werewolf | as Pyre |", "|---|---|---|---|---|---|---|");
  for (const m of j.members) {
    const s = (t: string) => m.sides[t] ? `${lg(m.sides[t].value)}${ci(m.sides[t], lg)} n${m.sides[t].seats}` : "-";
    L.push(`| ${m.member} | ${m.seats} | ${lg(m.skill)}${ci(m, lg)} | ${m.pts >= 0 ? "+" : ""}${m.pts.toFixed(1)} | ${s("centaur")} | ${s("werewolf")} | ${s("pyre")} |`);
  }
  if (Object.keys(j.models).length) L.push("", "Models: " + Object.entries(j.models).map(([k, v]) => `${k} ${lg(v.value)}${ci(v, lg)} (${v.seats} seats)`).join(", ") + ".", "");
  return L.join("\n");
}

// ───────────── CLI ─────────────
if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const argv = process.argv.slice(2);
  const flag = (n: string, d?: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
  const home = resolve(flag("home", process.env.GYM_HOME ?? "/mnt/project-files/gym")!);
  const rows = readLedger(home).filter(g => g.epoch === (flag("epoch", "gym-1")));
  const games = rows.filter(g => g.valid && g.seats?.length);
  let lam = { ...DEFAULT_LAMBDAS };
  const OFF = 1e6;
  const k = Number(flag("cv", "0"));
  const cvRows: string[] = [];
  if (k > 1) {
    // Coordinate search over the penalties, one at a time, two passes.
    // OFF (a huge penalty) lets cross-validation drop a term entirely when it does not predict held-out draws.
    const grid: Record<keyof Lambdas, number[]> = { roster: [0.3, 1, 3, 10], draw: [0.5, 1, 2, 4, 8, 16, OFF], skill: [2, 4, 8, 16, 32, OFF], side: [4, 8, 16, 32, 64, OFF], model: [0.5, 2, 8, OFF] };
    let best = cvLoss(games, lam, k);
    for (let pass = 0; pass < 2; pass++) for (const key of Object.keys(grid) as (keyof Lambdas)[]) for (const v of grid[key]) {
      if (v === lam[key]) continue;
      const trial = { ...lam, [key]: v }; const l = cvLoss(games, trial, k);
      cvRows.push(`${JSON.stringify(trial)} ${l.toFixed(4)}`);
      if (l < best - 1e-5) { best = l; lam = trial; }
    }
    const flat = (() => { const D0 = { ...lam, draw: 1e6, skill: 1e6, side: 1e6, model: 1e6 }; return cvLoss(games, D0, k); })();
    const noPlayers = cvLoss(games, { ...lam, skill: 1e6, side: 1e6, model: 1e6 }, k);
    const noDraws = cvLoss(games, { ...lam, draw: 1e6 }, k);
    console.error(`CV log loss per team row: chosen ${best.toFixed(4)}; without players ${noPlayers.toFixed(4)}; without draws ${noDraws.toFixed(4)}; roster only ${flat.toFixed(4)}`);
    cvRows.push(`chosen ${best.toFixed(4)} noPlayers ${noPlayers.toFixed(4)} noDraws ${noDraws.toFixed(4)} rosterOnly ${flat.toFixed(4)}`);
  }
  const boot = Number(flag("boot", "0"));
  const res = joint(rows, lam, boot);
  // If cross-validation switched the member terms off, still show member estimates, from a fit with them on at a
  // strong penalty, and say so: they are leads for targeted tests, not measurements.
  if (lam.skill >= OFF / 10) {
    const alt = joint(rows, { ...lam, skill: 16, side: 32 }, boot);
    res.members = alt.members; res.note = `Cross-validation chose no member terms (member skill did not predict held-out draws). The member table comes from a second fit with member penalty 16 and member-by-side 32; read it as leads, not measurements.`;
  }
  const md = toMarkdown(res);
  if (flag("out")) writeFileSync(flag("out")!, md); else console.log(md);
  if (flag("json")) writeFileSync(flag("json")!, JSON.stringify({ ...res, cv: cvRows }, null, 1));
}
