/**
 * What a deck's make-up says about its balance, before anyone plays it (docs/balance/README.md, "Screen decks first").
 *
 *   npx tsx sim/balance/deals.ts                 the make-ups nearest the middle of the fair range (report.ts), 5 to 8 seats
 *   npx tsx sim/balance/deals.ts AF6 KA6 P8      forecasts for these rosters, beside what they did
 *   npx tsx sim/balance/deals.ts --check         does it work? each roster forecast from the games of all the others
 *
 * A model of how often each team wins, from nothing but how many of each team are dealt to the players (ridge logistic
 * regression per team), averaged over every deal the deck can give. It does not know one card from another of the same
 * team: what a roster does beyond the forecast is what its cards and its talk do.
 *  - Lopsided deals: the chance of a deal in which one team is expected to win 60% or more.
 */
import { ROLE, ROLES, type RoleId } from "../../shared/roles.ts";
import { HARNESS_EPOCH, HOME, isCurrent, roster } from "../gym/epoch.ts";
import { canon, readLedger } from "../gym/joint.ts";
import { deckTeams, winners, type Game } from "./report.ts";

type Sizes = [centaur: number, werewolf: number, pyre: number];
const TEAMS = ["centaur", "werewolf", "pyre"] as const;
const idByName = new Map(ROLES.map(r => [r.name, r.id]));
const teamOf = (id: string) => TEAMS.indexOf(ROLE[id as RoleId]?.team as typeof TEAMS[number]);
const count = (teams: number[]): Sizes => [0, 1, 2].map(t => teams.filter(x => x === t).length) as Sizes;

const features = ([c, w, p]: Sizes): Record<string, number> => {
  const n = c + w + p;
  return { one: 1, [`n${n}`]: 1, [`d${c}-${w}-${p}`]: 1, c: c / n, w: w / n, p: p / n, lone: +(c <= 1), two: +(c === 2), w0: +(w === 0), w1: +(w === 1), w3: +(w >= 3) };
};
/** How strongly each weight is held at 0: exact team sizes more than their trends, because few games share them. */
const penalty = (k: string) => (k === "one" ? 1e-3 : k.startsWith("d") ? 6 : 3);

export function solve(A: number[][], b: number[]): number[] {
  const m = A.map((r, i) => [...r, b[i]]), n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i; for (let j = i + 1; j < n; j++) if (Math.abs(m[j][i]) > Math.abs(m[p][i])) p = j;
    [m[i], m[p]] = [m[p], m[i]];
    for (let j = i + 1; j < n; j++) { const f = m[j][i] / m[i][i]; if (f) for (let k = i; k <= n; k++) m[j][k] -= f * m[i][k]; }
  }
  const x = Array(n).fill(0); for (let i = n - 1; i >= 0; i--) { x[i] = m[i][n]; for (let k = i + 1; k < n; k++) x[i] -= m[i][k] * x[k]; x[i] /= m[i][i]; }
  return x;
}

export interface Deal { sizes: Sizes; won: [boolean, boolean, boolean] }
/** Learns from played deals; answers with each team's chance to win a deal of these sizes. */
export function fitDeals(deals: Deal[]): (s: Sizes) => number[] {
  const by = new Map<string, { s: Sizes; n: number; won: number[] }>();
  for (const d of deals) { const k = d.sizes.join("-"), x = by.get(k) ?? by.set(k, { s: d.sizes, n: 0, won: [0, 0, 0] }).get(k)!; x.n++; d.won.forEach((w, t) => (x.won[t] += +w)); }
  const rows = [...by.values()].map(x => ({ ...x, f: features(x.s) })), names = [...new Set(rows.flatMap(r => Object.keys(r.f)))], at = new Map(names.map((k, i) => [k, i]));
  const X = rows.map(r => names.map(k => r.f[k] ?? 0)), pen = names.map(penalty);
  const weights = TEAMS.map((_, t) => {
    let w: number[] = names.map(() => 0);
    for (let it = 0; it < 30; it++) {
      const H = names.map((_, i) => names.map((_, j) => (i === j ? pen[i] : 0))), g = names.map((_, i) => -pen[i] * w[i]);
      rows.forEach((r, k) => { const x = X[k], p = 1 / (1 + Math.exp(-x.reduce((a, v, i) => a + v * w[i], 0))), h = r.n * p * (1 - p); for (let i = 0; i < x.length; i++) if (x[i]) { g[i] += x[i] * (r.won[t] - r.n * p); for (let j = 0; j < x.length; j++) H[i][j] += h * x[i] * x[j]; } });
      const step = solve(H, g); w = w.map((v, i) => v + step[i]); if (Math.max(...step.map(Math.abs)) < 1e-6) break;
    }
    return w;
  });
  return s => { const f = Object.entries(features(s)); return weights.map((w, t) => (s[t] === 0 && t === 2 ? 0 : 1 / (1 + Math.exp(-f.reduce((a, [k, v]) => a + v * (w[at.get(k) ?? -1] ?? 0), 0))))); };
}

const choose = (n: number, k: number): number => (k < 0 || k > n ? 0 : k === 0 ? 1 : (choose(n - 1, k - 1) * n) / k);
export interface Forecast { shares: number[]; lopsided: number }
/** A deck of so many cards per team, `seats` of them dealt to players: each team's share of wins over all deals. */
export function forecast(model: (s: Sizes) => number[], cards: Sizes, seats: number): Forecast {
  const all = choose(cards[0] + cards[1] + cards[2], seats), shares = [0, 0, 0]; let lopsided = 0;
  for (let c = 0; c <= Math.min(seats, cards[0]); c++) for (let w = 0; w <= Math.min(seats - c, cards[1]); w++) {
    const p = seats - c - w, chance = (choose(cards[0], c) * choose(cards[1], w) * choose(cards[2], p)) / all; if (!chance) continue;
    const m = model([c, w, p]); m.forEach((x, t) => (shares[t] += chance * x)); if (Math.max(...m) >= 0.6) lopsided += chance;
  }
  return { shares, lopsided };
}

export const toDeal = (g: Game): Deal => { const w = winners(g); return { sizes: count(g.seats.map(s => teamOf(idByName.get(s.dealt) ?? ""))), won: TEAMS.map(t => w.includes(t)) as Deal["won"] }; };

if (process.argv[1]?.endsWith("deals.ts")) {
  const args = process.argv.slice(2), pc = (x: number) => `${Math.round(100 * x)}`.padStart(2), split = (x: number[]) => x.map(pc).join("/");
  // Three-team decks under the usual rules: with "one of each in the centre" everybody knows the sizes, and plays differently.
  const usable = (id: string) => { const r = roster(id); return !r.rules?.mixedCentre && !r.mustDeal && !!r.deck && deckTeams(r.deck).length === 3; };
  const games = (readLedger(HOME) as unknown as Game[]).filter(g => g.valid && g.epoch === HARNESS_EPOCH && isCurrent(g as never) && usable(g.roster));
  const model = fitDeals(games.map(toDeal)), played = (id: string) => games.filter(g => canon(g.roster) === canon(id));
  const shares = (gs: Game[]) => TEAMS.map((_, t) => gs.filter(g => toDeal(g).won[t]).length / gs.length);
  const cardsOf = (id: string) => count(roster(id).deck!.map(teamOf)), seatsOf = (id: string) => roster(id).deck!.length - (roster(id).center ?? 3);
  const line = (id: string, m = model) => { const f = forecast(m, cardsOf(id), seatsOf(id)), gs = played(id); return `${id.padEnd(5)} cards ${cardsOf(id).join("-")}  forecast ${split(f.shares)}  lopsided deals ${pc(f.lopsided)}%  ${gs.length ? `played ${split(shares(gs))} (${gs.length})` : "not played"}`; };
  console.log(`${games.length} games. Splits are Centaurs/Werewolves/Pyre, cards in the same order.`);
  if (args.includes("--check")) {
    const ids = [...new Set(games.map(g => canon(g.roster)))].filter(id => played(id).length >= 30); let off = 0, usual = 0;
    for (const id of ids) {
      const rest = games.filter(g => canon(g.roster) !== id), f = forecast(fitDeals(rest.map(toDeal)), cardsOf(id), seatsOf(id)).shares, avg = shares(rest), real = shares(played(id));
      real.forEach((x, t) => { off += (x - f[t]) ** 2; usual += (x - avg[t]) ** 2; });
      console.log(line(id, fitDeals(rest.map(toDeal))));
    }
    const rms = (x: number) => (100 * Math.sqrt(x / (3 * ids.length))).toFixed(1);
    console.log(`Each forecast without the roster's own games. Off by ${rms(off)} points (root mean square); calling every roster average is off by ${rms(usual)}. Chance alone, at 60 games: about 6.`);
  } else if (args.length) args.forEach(id => console.log(line(id)));
  else for (const n of [5, 6, 7, 8]) {
    const all: { cards: Sizes; f: Forecast }[] = [];
    for (let w = 2; w <= 4; w++) for (let p = 1; p <= 4; p++) { const c = n + 3 - w - p; if (c >= 3) all.push({ cards: [c, w, p], f: forecast(model, [c, w, p], n) }); }
    console.log(`\n${n} seats, 3 in the centre, nearest the middle of the fair range first:`);
    const off = ({ cards, f }: typeof all[number]) => Math.max(...cards.map((x, t) => Math.abs(f.shares[t] - (x / (n + 3) + 1 / 3) / 2)));
    all.sort((a, b) => off(a) - off(b)).slice(0, 6).forEach(x => console.log(`  ${x.cards.join("-")}  ${split(x.f.shares)}  lopsided deals ${pc(x.f.lopsided)}%`));
  }
}
