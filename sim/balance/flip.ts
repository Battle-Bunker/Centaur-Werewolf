/**
 * Why do some draws always end the same way? Compares replays of one fixed deal and night (same fingerprint) and asks
 * which features of the draw go with a repeated winner.
 *
 *   npx tsx sim/balance/flip.ts [--epoch gym-2]        default: every epoch, compared inside each epoch
 *
 * Flip rate = chance that two replays of a draw have different winners, each draw weighted by its replays minus one.
 * The p values shuffle features between the draws of one epoch. About 25 features are tried, so expect one below 0.05 by
 * chance alone: a feature is a lead for a one-card roster contrast, never a result.
 */
import { resolve } from "node:path";
import { ROLES } from "../../shared/roles.ts";
import { readLedger, type Row } from "../gym/joint.ts";
import { votedSeat } from "./predict-math.ts";

type Game = Row & { fingerprint: string | null; seats: (Row["seats"][number] & { dealt: string; held: string; votedFor?: unknown })[] };
const epochFlag = process.argv.indexOf("--epoch"), only = epochFlag > 0 ? process.argv[epochFlag + 1] : null;
const games = (readLedger(resolve(process.env.GYM_HOME ?? "/mnt/project-files/gym")) as Game[]).filter(g => g.valid && g.night !== "played" && g.fingerprint && (!only || g.epoch === only));
const wolf = new Set(ROLES.filter(r => r.tags.includes("wolf")).map(r => r.name)), names = ROLES.map(r => r.name);
const outcome = (g: Game) => `${g.winningTeam}${g.pyreWon ? "+pyre" : ""}`, side = (t: string) => t.toLowerCase().split(" ")[0];

function features(g: Game): Record<string, boolean> {
  const s = g.seats, on = (t: string) => s.filter(x => side(x.team) === t).length, wolves = s.filter(x => wolf.has(x.held)).length, moved = s.filter(x => x.dealt !== x.held).length;
  return {
    "7 or more players": s.length >= 7, "one Werewolf held": wolves === 1, "two or more Werewolves held": wolves >= 2,
    "three or more Werewolf-team seats": on("werewolf") >= 3, "Centaurs hold most seats": on("centaur") * 2 > s.length,
    "Phoenix held": s.some(x => x.held === "Phoenix"), "two or more Pyre seats": on("pyre") >= 2, "no Pyre seat": on("pyre") === 0,
    "a card moved": moved > 0, "three or more cards moved": moved >= 3, "a Werewolf changed hands": s.some(x => wolf.has(x.dealt) !== wolf.has(x.held)),
    ...Object.fromEntries(names.map(n => [`${n} dealt`, s.some(x => x.dealt === n)])),
  };
}
/** The seats with the most votes. */
function accused(g: Game): Set<number> {
  const c = new Map<number, number>(); for (const s of g.seats) { const v = votedSeat(s.votedFor); if (v !== null) c.set(v, (c.get(v) ?? 0) + 1); }
  const top = Math.max(0, ...c.values()); return new Set([...c].filter(([, n]) => n === top).map(([k]) => k));
}
interface Draw { epoch: string; w: number; flip: number; f: Record<string, boolean> }
const byDraw = new Map<string, Game[]>();
for (const g of games) { const k = `${g.epoch}|${g.seeds ?? g.campaign}|${g.draw}|${g.fingerprint}`; byDraw.set(k, [...(byDraw.get(k) ?? []), g]); }
const pairs = { same: [0, 0], other: [0, 0] }, draws: Draw[] = [];
for (const d of byDraw.values()) {
  if (d.length < 2) continue;
  let n = 0, differ = 0;
  for (let i = 0; i < d.length; i++) for (let j = i + 1; j < d.length; j++) {
    const flip = outcome(d[i]) !== outcome(d[j]), b = accused(d[j]), kind = [...accused(d[i])].some(x => b.has(x)) ? pairs.same : pairs.other;
    n++; kind[0]++; if (flip) { differ++; kind[1]++; }
  }
  draws.push({ epoch: d[0].epoch, w: d.length - 1, flip: differ / n, f: features(d[0]) });
}
const rate = (ds: Draw[]) => ds.reduce((a, d) => a + d.w * d.flip, 0) / ds.reduce((a, d) => a + d.w, 0), size = (ds: Draw[]) => ds.reduce((a, d) => a + d.w, 0), pct = (x: number) => `${Math.round(100 * x)}%`;
const epochs = [...new Set(draws.map(d => d.epoch))].sort();
for (const e of epochs) { const ds = draws.filter(d => d.epoch === e); console.log(`${e}: flip rate ${pct(rate(ds))} over ${ds.length} replayed draws`); }
console.log(`Same most-voted player in both replays (${pairs.same[0]} pairs): winner repeats ${pct(1 - pairs.same[1] / pairs.same[0])}. Another player (${pairs.other[0]} pairs): ${pct(1 - pairs.other[1] / pairs.other[0])}.\n`);

/** Difference in flip rate with and without a feature, compared inside each epoch. */
function effect(ds: Draw[], has: (i: number) => boolean): number | null {
  let num = 0, den = 0;
  for (const e of epochs) {
    const a: Draw[] = [], b: Draw[] = []; ds.forEach((d, i) => { if (d.epoch === e) (has(i) ? a : b).push(d); });
    if (a.length && b.length) { const w = (size(a) * size(b)) / (size(a) + size(b)); num += w * (rate(a) - rate(b)); den += w; }
  }
  return den ? num / den : null;
}
const rows = Object.keys(draws[0]?.f ?? {}).flatMap(name => {
  const with_ = draws.filter(d => d.f[name]), without = draws.filter(d => !d.f[name]); if (with_.length < 8 || without.length < 8) return [];
  const real = effect(draws, i => draws[i].f[name]); if (real === null) return [];
  let extreme = 0; const runs = 500;
  for (let r = 0; r < runs; r++) {
    const flags = draws.map(d => d.f[name]);
    for (const e of epochs) { const idx = draws.flatMap((d, i) => (d.epoch === e ? [i] : [])); for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [flags[idx[i]], flags[idx[j]]] = [flags[idx[j]], flags[idx[i]]]; } }
    if (Math.abs(effect(draws, i => flags[i]) ?? 0) >= Math.abs(real) - 1e-9) extreme++;
  }
  return [{ name, real, p: extreme / runs, cells: epochs.map(e => { const c = (x: Draw[]) => { const y = x.filter(d => d.epoch === e); return y.length ? `${pct(rate(y))} (${y.length})` : "-"; }; return `${c(with_)} / ${c(without)}`; }) }];
}).sort((a, b) => a.p - b.p);
console.log(`| feature of the draw | flip rate change | p | ${epochs.map(e => `${e}: with / without (draws)`).join(" | ")} |\n|---|---|---|${epochs.map(() => "---|").join("")}`);
for (const r of rows) console.log(`| ${r.name} | ${r.real > 0 ? "+" : ""}${Math.round(100 * r.real)} pts | ${r.p.toFixed(2)} | ${r.cells.join(" | ")} |`);
