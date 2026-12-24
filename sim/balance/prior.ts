/**
 * What the other rosters say about a roster before, and beside, its own games.
 *
 * Rosters differ less than their first results do. In run 2 (1,146 games, 71 rosters) half of a roster's nights foretold the
 * other half best when its own results were mixed with 60 to 100 games' worth of the average roster; taken alone they did
 * worse than simply naming the average. So every team's share is pulled to the average roster's, as strongly as the
 * ledger itself asks for: the spread between rosters is measured from pairs of games of one roster on different nights
 * (replays of one night resemble each other, which is the night's doing and not the roster's).
 */
export interface Prior { mean: number; /** How many games of the average roster it is worth. */ weight: number }
export interface Outcome { roster: string; /** Deal and night. */ night: string; won: boolean }

/** How alike two replays of one night are, as a correlation of a team's win (run 2: 0.20 to 0.27). */
const NIGHT_LIKENESS = 0.24;
/** Run 2's answer, which holds until this epoch's own games say otherwise: worth `START_PAIRS` pairs of games. */
const START_WEIGHT = 60, START_PAIRS = 1500;

/** The prior of one team, from its result in every game of the decks that hold it. */
export function learnPrior(games: Outcome[], even = 1 / 3): Prior {
  const mean = (games.filter(g => g.won).length + 6 * even) / (games.length + 6), by = new Map<string, Map<string, [number, number]>>();
  for (const g of games) { const ns = by.get(g.roster) ?? by.set(g.roster, new Map()).get(g.roster)!, c = ns.get(g.night) ?? ns.set(g.night, [0, 0]).get(g.night)!; c[0] += Number(g.won) - mean; c[1]++; }
  let sum = START_PAIRS * mean * (1 - mean) / (START_WEIGHT + 1), pairs = START_PAIRS;
  for (const ns of by.values()) {
    const cells = [...ns.values()], s = cells.reduce((a, c) => a + c[0], 0), n = cells.reduce((a, c) => a + c[1], 0);
    sum += (s * s - cells.reduce((a, c) => a + c[0] ** 2, 0)) / 2; pairs += (n * n - cells.reduce((a, c) => a + c[1] ** 2, 0)) / 2;
  }
  const spread = Math.max(0, sum / pairs);
  return { mean, weight: Math.min(200, Math.max(6, mean * (1 - mean) / Math.max(1e-6, spread) - 1)) };
}

/** Games that `n` games on `nights` nights are worth, given that replays of a night resemble each other. */
export const worth = (n: number, nights: number) => (n ? n / (1 + NIGHT_LIKENESS * (n / Math.max(1, nights) - 1)) : 0);

/** The two parameters of the Beta belief about a team's true share. */
export function belief(prior: Prior, wins: number, n: number, nights: number): [number, number] {
  const w = n ? worth(n, nights) / n : 0;
  return [prior.mean * prior.weight + wins * w, (1 - prior.mean) * prior.weight + (n - wins) * w];
}
