/** The arithmetic of sim/balance/predict.ts: observed profiles with their noise, belief densities, scores. No I/O. */
export const METRICS = ["centaur", "werewolf", "pyre", "flip", "accuracy", "pile", "sway"] as const;
export type Metric = (typeof METRICS)[number];
/** Best estimate and the interval holding `confidence` (default 0.8) of the belief. */
export interface Guess { p: number; low: number; high: number; confidence?: number }
export interface Measured { x: number; se: number }
export interface Obs { games: number; draws: number; at: Partial<Record<Metric, Measured>> }
interface Game { arm?: { team: string }; draw: string; seeds?: string; campaign: string; winningTeam: string | null; pyreWon: boolean | null; seats: { seat: number; team: string; votedFor?: unknown }[] }

const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);
const teamKey = (t: string) => (t ?? "").toLowerCase().split(" ")[0];
/** "Heron (seat 2)" -> 2. */
export const votedSeat = (v: unknown): number | null => { const m = String(v ?? "").match(/\(seat (\d+)\)/); return m ? Number(m[1]) : null; };
/** Correlation assumed between games of one draw when counting how much they tell about the roster. */
const DRAW_ICC = 0.15;

/** A roster's observed profile, each measure with a standard error that allows for games sharing a draw. Sway is added by predict.ts. */
export function observe(games: Game[]): Obs {
  const draws = new Map<string, Game[]>();
  for (const g of games) { const k = `${g.seeds ?? g.campaign}/${g.draw}`; draws.set(k, [...(draws.get(k) ?? []), g]); }
  const n = games.length, at: Obs["at"] = {};
  if (!n) return { games: 0, draws: 0, at };
  // Each draw of m games is worth m / (1 + (m - 1) icc) independent ones.
  const eff = [...draws.values()].reduce((a, d) => a + d.length / (1 + (d.length - 1) * DRAW_ICC), 0);
  const share = (x: number, size: number): Measured => { const q = (x * size + 1) / (size + 2); return { x, se: Math.sqrt((q * (1 - q)) / size) }; };
  at.centaur = share(mean(games.map(g => (g.winningTeam === "centaur" ? 1 : 0))), eff);
  at.werewolf = share(mean(games.map(g => (g.winningTeam === "werewolf" ? 1 : 0))), eff);
  at.pyre = share(mean(games.map(g => (g.pyreWon ? 1 : 0))), eff);
  // Flip rate: all pairs inside a draw. A draw of m games carries about m - 1 independent comparisons. In a skewed night
  // (docs/balance/SKILL.md) only games with the same strong team compare, or the change of players would count as a flip.
  const replays = new Map<string, Game[]>();
  for (const [k, d] of draws) for (const g of d) { const r = `${k}/${g.arm?.team ?? ""}`; replays.set(r, [...(replays.get(r) ?? []), g]); }
  let weight = 0, diff = 0;
  for (const d of replays.values()) {
    const m = d.length; if (m < 2) continue;
    const o = d.map(g => `${g.winningTeam}/${!!g.pyreWon}`); let differ = 0;
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) if (o[i] !== o[j]) differ++;
    diff += (m - 1) * (differ / ((m * (m - 1)) / 2)); weight += m - 1;
  }
  if (weight >= 4) at.flip = share(diff / weight, weight);
  const acc: number[] = [], pile: number[] = [];
  for (const g of games) {
    const team = new Map(g.seats.map(s => [s.seat, teamKey(s.team)])), to = g.seats.map(s => ({ from: teamKey(s.team), seat: votedSeat(s.votedFor) })).filter(v => v.seat !== null);
    const honest = to.filter(v => v.from === "centaur");
    // Only where there is a Werewolf-team player to find.
    if (honest.length && [...team.values()].includes("werewolf")) acc.push(mean(honest.map(v => (team.get(v.seat!) === "werewolf" ? 1 : 0))));
    if (to.length) { const c = new Map<number, number>(); for (const v of to) c.set(v.seat!, (c.get(v.seat!) ?? 0) + 1); pile.push(Math.max(...c.values()) / to.length); }
  }
  const spread = (xs: number[]): Measured | undefined => { if (xs.length < 4) return undefined; const m = mean(xs), sd = Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1)); return { x: m, se: Math.max(0.01, sd / Math.sqrt((xs.length * eff) / n)) }; };
  at.accuracy = spread(acc); at.pile = spread(pile);
  return { games: n, draws: draws.size, at };
}

const GRID = 400;
/** A belief as weights over GRID cells of [0, 1]: the Beta with mean p whose mass between low and high is `confidence`. */
export function density(g: Guess): number[] {
  const key = `${g.p.toFixed(4)}|${g.low.toFixed(4)}|${g.high.toFixed(4)}|${g.confidence ?? 0.8}`;
  let d = densities.get(key); if (!d) densities.set(key, (d = betaFor(g)));
  return d;
}
const densities = new Map<string, number[]>();
function betaFor(g: Guess): number[] {
  const p = Math.min(0.99, Math.max(0.01, g.p)), want = g.confidence ?? 0.8;
  const lo = Math.min(g.low, p - 0.005), hi = Math.max(g.high, p + 0.005);
  const beta = (s: number) => { const l = Array.from({ length: GRID }, (_, i) => { const t = (i + 0.5) / GRID; return (p * s - 1) * Math.log(t) + ((1 - p) * s - 1) * Math.log(1 - t); }), top = Math.max(...l), w = l.map(x => Math.exp(x - top)), sum = w.reduce((a, b) => a + b, 0); return w.map(x => x / sum); };
  const mass = (w: number[]) => w.reduce((a, x, i) => { const t = (i + 0.5) / GRID; return a + (t >= lo && t <= hi ? x : 0); }, 0);
  let a = Math.log(1.5), b = Math.log(600);
  for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (mass(beta(Math.exp(m))) < want) a = m; else b = m; }
  return beta(Math.exp((a + b) / 2));
}
/** Log likelihood of the observed value under a belief about the true one, with the observation's own noise. Proper. */
export function logScore(belief: number[], o: Measured): number {
  let s = 0;
  for (let i = 0; i < GRID; i++) { const z = (o.x - (i + 0.5) / GRID) / o.se; s += belief[i] * Math.exp(-0.5 * z * z); }
  // Floor: no single surprise may cost more than about 7 nats.
  return Math.log(Math.max(s, 1e-3)) - Math.log(o.se);
}
/** Was the observed value inside the stated range? */
export const intervalScore = (g: Guess, o: Measured) => o.x >= g.low && o.x <= g.high;

/** Overlap of two decks, 0 to 1: shared cards over the larger deck, sharpened so that only close decks count. */
export function similarity(a: string[], b: string[]): number {
  const count = (d: string[]) => d.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<string, number>()), ca = count(a), cb = count(b);
  let both = 0; for (const [x, n] of ca) both += Math.min(n, cb.get(x) ?? 0);
  return (both / Math.max(a.length, b.length)) ** 2;
}
/** Gaussian-process prediction at one point: `obs[i].k` its similarity to the point, K the similarities between them. */
export function gp(obs: { k: number; y: number; se: number }[], K: number[][], sd: number): { mean: number; sd: number } {
  const n = obs.length, v = sd * sd; if (!n) return { mean: 0, sd };
  const A = K.map((r, i) => [...r.map((x, j) => v * x + (i === j ? obs[i].se ** 2 + 1e-6 : 0)), v * obs[i].k, obs[i].y]);
  for (let c = 0; c < n; c++) {
    let best = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[best][c])) best = r;
    [A[c], A[best]] = [A[best], A[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j < n + 2; j++) A[r][j] -= f * A[c][j]; }
  }
  // After elimination: column n holds K^-1 k, column n + 1 holds K^-1 y.
  const kInv = A.map((r, i) => r[n] / r[i]), yInv = A.map((r, i) => r[n + 1] / r[i]);
  return { mean: obs.reduce((a, o, i) => a + v * o.k * yInv[i], 0), sd: Math.sqrt(Math.max(0.03 ** 2, v - obs.reduce((a, o, i) => a + v * o.k * kInv[i], 0))) };
}

/** Bayesian line from what an author said to what was observed. Prior: face value (intercept 0 +- 0.15, slope 1 +- 0.5),
 * said-values centred at 0.4. `sd` is the spread left around the line. */
export function calibrate(past: { said: number; was: number; se: number }[]): { at: (said: number) => number; sd: number } {
  const between = 0.08 ** 2, a0 = 1 / 0.15 ** 2, b0 = 1 / 0.5 ** 2;
  let A = a0, B = 0, C = b0, u = 0, v = 0;
  for (const r of past) { const w = 1 / (r.se ** 2 + between), x = r.said - 0.4, y = r.was - r.said; A += w; B += w * x; C += w * x * x; u += w * y; v += w * x * y; }
  const det = A * C - B * B, shift = (C * u - B * v) / det, tilt = (A * v - B * u) / det, at = (said: number) => said + shift + tilt * (said - 0.4);
  // Left-over error with the sampling noise removed; four pseudo-observations of 0.12.
  const sd = Math.sqrt((4 * 0.12 ** 2 + past.reduce((s, r) => s + Math.max(0, (r.was - at(r.said)) ** 2 - r.se ** 2), 0)) / (4 + past.length));
  return { at, sd };
}
