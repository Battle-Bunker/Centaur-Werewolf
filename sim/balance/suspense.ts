/**
 * Is the talk worth having? How far the day moves the table, per roster (docs/balance/README.md, "What we measure").
 *
 *   npx tsx sim/gamedb/cli.ts sync && npx tsx sim/balance/suspense.ts [--min 30]
 *
 * From the seat each AI player privately leans to after every time it speaks:
 *  - Escaped: the table's front suspect halfway through the talk was not eliminated. The second half mattered.
 *  - Leads: how often the front suspect changed. - Moves: changes of mind per player.
 *  - Close: the top two vote counts were at most one apart.
 * F compares the spread between rosters with chance: about 1 means the rosters cannot be told apart in that column.
 */
import { DatabaseSync } from "node:sqlite";
import { HARNESS_EPOCH, HOME } from "../gym/epoch.ts";

/** The front suspect after each lean, from when half the table (at least 3) has leaned; ties keep the last front one out. */
export function fronts(leans: { seat: number; pick: number }[], seats: number): { fronts: number[]; moves: number } {
  const now = new Map<number, number>(), out: number[] = []; let moves = 0;
  for (const { seat, pick } of leans) {
    if (now.has(seat) && now.get(seat) !== pick) moves++;
    now.set(seat, pick);
    if (now.size < Math.max(3, Math.floor(seats / 2))) continue;
    const top = tally([...now.values()]); if (top.length === 1 || top[0][1] > top[1][1]) out.push(top[0][0]);
  }
  return { fronts: out, moves };
}
const tally = (xs: number[]) => [...xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map<number, number>())].sort((a, b) => b[1] - a[1]);
export const spread = (groups: number[][]): number => {
  const all = groups.flat(), mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length, m = mean(all);
  const between = groups.reduce((a, g) => a + g.length * (mean(g) - m) ** 2, 0) / (groups.length - 1), within = groups.reduce((a, g) => { const k = mean(g); return a + g.reduce((s, x) => s + (x - k) ** 2, 0); }, 0) / (all.length - groups.length);
  return between / within;
};

if (process.argv[1]?.endsWith("suspense.ts")) {
  const i = process.argv.indexOf("--min"), min = i > 0 ? Number(process.argv[i + 1]) : 30;
  const db = new DatabaseSync(`${HOME}/games.db`, { readOnly: true }), rows = <T>(q: string) => db.prepare(q).all() as T[];
  const mine = `(SELECT id FROM games WHERE valid = 1 AND current = 1 AND epoch = '${HARNESS_EPOCH}')`;
  const group = <T extends { game: string }>(xs: T[]) => { const m = new Map<string, T[]>(); for (const x of xs) (m.get(x.game) ?? m.set(x.game, []).get(x.game)!).push(x); return m; };
  const leans = group(rows<{ game: string; seat: number; pick: number }>(`SELECT game, seat, pick FROM turns WHERE kind = 'speak' AND pick IS NOT NULL AND game IN ${mine} ORDER BY game, n`));
  const seats = group(rows<{ game: string; seat: number; vote: number | null; fell: number }>(`SELECT game, seat, vote, fell FROM seats WHERE game IN ${mine}`));
  const by = new Map<string, number[][]>();
  for (const g of rows<{ id: string; roster: string; players: number }>(`SELECT id, roster, players FROM games WHERE id IN ${mine}`)) {
    const f = fronts(leans.get(g.id) ?? [], g.players), ss = seats.get(g.id) ?? []; if (f.fronts.length < 4) continue;
    const half = f.fronts[f.fronts.length >> 1], votes = tally(ss.flatMap(s => (s.vote === null ? [] : [s.vote])));
    (by.get(g.roster) ?? by.set(g.roster, []).get(g.roster)!).push([+!ss.some(s => s.seat === half && s.fell), f.fronts.filter((x, k) => k && x !== f.fronts[k - 1]).length, f.moves / g.players, +((votes[0]?.[1] ?? 0) - (votes[1]?.[1] ?? 0) <= 1)]);
  }
  const mean = (g: number[][], c: number) => g.reduce((a, x) => a + x[c], 0) / g.length, cells = (g: number[][]) => [`${Math.round(100 * mean(g, 0))}%`, mean(g, 1).toFixed(1), mean(g, 2).toFixed(1), `${Math.round(100 * mean(g, 3))}%`].join(" | ");
  const kept = [...by].filter(([, g]) => g.length >= min).sort((a, b) => mean(b[1], 0) - mean(a[1], 0));
  console.log("| roster | games | escaped | leads | moves | close |\n|---|---|---|---|---|---|");
  for (const [id, g] of kept) console.log(`| ${id} | ${g.length} | ${cells(g)} |`);
  const all = [...by.values()].flat(); console.log(`| all | ${all.length} | ${cells(all)} |`);
  if (kept.length > 1) console.log(`| F | ${kept.length} rosters | ${[0, 1, 2, 3].map(c => spread(kept.map(([, g]) => g.map(x => x[c]))).toFixed(1)).join(" | ")} |`);
}
