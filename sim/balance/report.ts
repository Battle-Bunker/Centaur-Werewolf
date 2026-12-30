/**
 * The scoreboard of Game Balance Optimisation (docs/balance/README.md): what the ledger says about rosters and cards.
 *
 *   npx tsx sim/balance/report.ts [--campaign gbo1] [--epoch gym-2] [--write]    --write: $GYM_HOME/balance.md and .json
 *
 * Counts current games only (sim/gym/epoch.ts: same epoch, same version of every card), any campaign unless one is named.
 *  - Balanced: every team the deck can seat wins somewhere between its share of the players and an even share, give or
 *    take 8 points (Chris, 30 December 2026: a relaxed range, not a target). P(balanced) is the posterior chance of that (Beta per team, its prior the average roster's share, weighed as the ledger asks: prior.ts).
 *  - Flip: two replays of one draw (same deal, same night) ended with different winners. It is the direct measure of
 *    "the day decides": 0 means the deal decides, and an evenly balanced three-team deck decided by talk gives about 2/3.
 *  - Sway: how much more often a team wins with all the strong players than against them (sim/balance/skill.ts).
 *  - Follows: of the skewed games, how many the favoured team won. High only where the night leaves every team a chance AND
 *    the cleverer side takes it, so it holds flip rate and sway in one count that needs no model.
 *  - Good: P(balanced) x follows, the number that ranks rosters. Follows is shrunk towards the average roster's. Without skewed
 *    games (older epochs) it is flip rate x sway against the average roster's instead.
 */
import { writeFileSync } from "node:fs";
import { PRIMARY_ROLES, ROLE, ROLES, type RoleId } from "../../shared/roles.ts";
import { HARNESS_EPOCH, HOME, isCurrent, roster } from "../gym/epoch.ts";
import { canon, drawKey, readLedger, type Row } from "../gym/joint.ts";
import { belief, learnPrior, type Prior } from "./prior.ts";
import { fitSkill, follows, FOLLOW_WEIGHT, type Arm, type SkillGame } from "./skill.ts";

type Team = "centaur" | "werewolf" | "pyre";
export interface Game extends Row { at: string; session: string; fingerprint?: string | null; roleKey?: string; deck?: string[]; arm?: Arm; seats: (Row["seats"][number] & { dealt: string; held: string; servedModel?: string })[] }
const TEAMS: Team[] = ["centaur", "werewolf", "pyre"];
const idByName = new Map(ROLES.map(r => [r.name, r.id]));
export const winners = (g: Pick<Row, "winningTeam" | "pyreWon">): Team[] => [...(g.winningTeam && g.winningTeam !== "nobody" ? [g.winningTeam as Team] : []), ...(g.pyreWon ? ["pyre" as Team] : [])];
export const deckTeams = (deck: string[]): Team[] => TEAMS.filter(t => t === "centaur" || deck.some(id => ROLE[id as RoleId]?.team === t));

// A seeded generator, so that the same ledger always gives the same table.
let state = 1; const rnd = () => { state = (state * 48271) % 2147483647; return state / 2147483647; };
const normal = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
function gamma(a: number): number { if (a < 1) return gamma(a + 1) * rnd() ** (1 / a); const d = a - 1 / 3, c = 1 / Math.sqrt(9 * d); for (;;) { const x = normal(), v = (1 + c * x) ** 3; if (v > 0 && Math.log(rnd()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v; } }
const beta = (a: number, b: number) => { const x = gamma(a); return x / (x + gamma(b)); };

/** Points a team may win beyond the range from its share of the players to an even share. */
export const SLACK = 0.08;
/** The win shares that count as balanced for each team of a deck (Chris, 30 December 2026: "somewhere between" shares in proportion to
 * the team's players and even ones, "a relaxed range"). A team's share of the players is, on average, its share of the cards. */
export function fairRange(deck: string[], teams: Team[] = deckTeams(deck)): [number, number][] {
  const even = 1 / teams.length;
  return teams.map(t => { const own = deck.filter(id => ROLE[id as RoleId]?.team === t).length / deck.length; return [Math.max(0, Math.min(own, even) - SLACK), Math.max(own, even) + SLACK]; });
}
/** Chance that every team's true share lies in its range. */
export function pBalanced(wins: number[], n: number, ranges: [number, number][], priors: Prior[] = wins.map(() => ({ mean: 1 / wins.length, weight: wins.length })), nights = n, samples = 3000): number {
  const ab = wins.map((w, i) => belief(priors[i], w, n, nights)); state = 1; let ok = 0;
  for (let i = 0; i < samples; i++) if (ab.every(([a, b], t) => { const s = beta(a, b); return s >= ranges[t][0] && s <= ranges[t][1]; })) ok++;
  return ok / samples;
}

/** Deal and night of a game. */
export const nightKey = (g: Game) => `${drawKey(g)}/${g.fingerprint ?? ""}`;
/** What the average roster says about each team, by how many teams a deck has (two-team decks share out the wins otherwise). */
export function teamPriors(games: Game[]): (teams: Team[]) => Prior[] {
  const deckOf = new Map<string, Team[]>(); for (const g of games) { const id = canon(g.roster); if (!deckOf.has(id)) deckOf.set(id, deckTeams(g.deck ?? roster(id).deck ?? [])); }
  const memo = new Map<string, Prior>();
  return teams => teams.map(t => { const k = `${t}/${teams.length}`; if (!memo.has(k)) memo.set(k, learnPrior(games.filter(g => { const d = deckOf.get(canon(g.roster))!; return d.length === teams.length && d.includes(t); }).map(g => ({ roster: canon(g.roster), night: nightKey(g), won: winners(g).includes(t) })), 1 / teams.length)); return memo.get(k)!; });
}

/** Replay pairs of the same draw, and how many of them ended with different winners. Games that favoured different teams
 * with the strong tier are no pair: what differs between them is skill, which sway measures. */
export function flips(games: Game[]): { pairs: number; flipped: number } {
  const by = new Map<string, Game[]>(); for (const g of games) { const k = `${nightKey(g)}/${g.arm?.team ?? ""}`; (by.get(k) ?? by.set(k, []).get(k)!).push(g); }
  // Each night counts for its number of replays after the first, however many pairs those make, so that one night played
  // six times does not outweigh ten nights played twice.
  let pairs = 0, flipped = 0;
  for (const gs of by.values()) { let n = 0, f = 0; for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) { n++; if (winners(gs[i]).join() !== winners(gs[j]).join()) f++; } if (n) { pairs += gs.length - 1; flipped += (gs.length - 1) * f / n; } }
  return { pairs, flipped };
}

/** Pairs of the average roster a flip rate is mixed with: run 2's 71 rosters did not differ in it more than chance allows. */
const FLIP_WEIGHT = 40;
export interface RosterScore { id: string; name: string; seats: number; deck: string[]; teams: Team[]; n: number; wins: Record<string, number>; pBalanced: number; pairs: number; flipped: number; flip: number; /** Against the strong tier's opponents, in win share; NaN when no game mixed tiers. */ sway: number; /** Skewed games, those the favoured team won, and that rate pulled to the average roster's. */ skewed: number; followed: number; follow: number; good: number }
export function scoreRosters(games: Game[]): RosterScore[] {
  const by = new Map<string, Game[]>(); for (const g of games) { const k = canon(g.roster); (by.get(k) ?? by.set(k, []).get(k)!).push(g); }
  const all = flips(games), base = (all.flipped + 1) / (all.pairs + 2);
  const priors = teamPriors(games);
  const skill = fitSkill(games as SkillGame[]), sways = new Map(skill.rosters.map(r => [r.roster, r.sway.x])), usual = skill.sway.x;
  const fa = follows(games as SkillGame[]), usualFollow = fa.games ? fa.won / fa.games : NaN;
  return [...by].map(([id, gs]) => {
    const fo = follows(gs as SkillGame[]), follow = fa.games ? (fo.won + FOLLOW_WEIGHT * usualFollow) / (fo.games + FOLLOW_WEIGHT) : NaN;
    const deck = gs[0].deck ?? roster(id).deck ?? [], teams = deckTeams(deck), f = flips(gs);
    const wins = Object.fromEntries(teams.map(t => [t, gs.filter(g => winners(g).includes(t)).length]));
    const p = pBalanced(teams.map(t => wins[t]), gs.length, fairRange(deck, teams), priors(teams), new Set(gs.map(nightKey)).size), flip = (f.flipped + FLIP_WEIGHT * base) / (f.pairs + FLIP_WEIGHT), sway = usual > 0.02 ? sways.get(id) ?? NaN : NaN;
    let name = id; try { name = roster(id).name ?? id; } catch { /* imported roster */ }
    return { id, name, seats: gs[0].seats.length, deck, teams, n: gs.length, wins, pBalanced: p, ...f, flip, sway, skewed: fo.games, followed: fo.won, follow, good: p * (fa.games ? follow : flip * (Number.isFinite(sway) ? Math.max(0, sway) / usual : 1)) };
  }).sort((a, b) => b.good - a.good);
}

export interface CardScore { id: string; name: string; team: string; primary: boolean; rosters: number; good: number; dealt: number; centre: number; /** Change in each team's win share when the card is dealt to a player rather than left in the centre, within rosters. */ shift: Partial<Record<Team, number>>; se: number; /** Games won by the player dealt it, less what their roster's average seat wins. */ holder: number; holderSe: number }
export function scoreCards(games: Game[], rosters: RosterScore[]): CardScore[] {
  const byId = new Map(rosters.map(r => [r.id, r])), out: CardScore[] = [];
  for (const id of new Set(rosters.flatMap(r => r.deck))) {
    const role = ROLE[id as RoleId]; if (!role) continue;
    const mine = rosters.filter(r => r.deck.includes(id));
    // Within each roster: games with the card in play against games with every copy in the centre, weighted by precision.
    let w = 0, dealt = 0, centre = 0, hs = 0, hn = 0; const sum: Record<Team, number> = { centaur: 0, werewolf: 0, pyre: 0 };
    for (const r of mine) {
      const gs = games.filter(g => canon(g.roster) === r.id), inPlay = gs.filter(g => g.seats.some(s => idByName.get(s.dealt) === id)), out2 = gs.filter(g => !inPlay.includes(g));
      dealt += inPlay.length; centre += out2.length;
      const seatWin = gs.flatMap(g => g.seats).filter(s => s.won).length / Math.max(1, gs.flatMap(g => g.seats).length);
      for (const s of inPlay.flatMap(g => g.seats).filter(s => idByName.get(s.dealt) === id)) { hs += Number(s.won) - seatWin; hn++; }
      if (!inPlay.length || !out2.length) continue;
      const pw = 1 / (1 / inPlay.length + 1 / out2.length); w += pw;
      for (const t of TEAMS) { const rate = (xs: Game[]) => xs.filter(g => winners(g).includes(t)).length / xs.length; sum[t] += pw * (rate(inPlay) - rate(out2)); }
    }
    out.push({ id, name: role.name, team: role.team, primary: role.library === "primary", rosters: mine.length, good: mine.filter(r => r.n >= 8 && byId.get(r.id)!.pBalanced >= 0.5).length, dealt, centre,
      shift: w ? Object.fromEntries(TEAMS.map(t => [t, sum[t] / w])) : {}, se: w ? 0.47 / Math.sqrt(w) : NaN, holder: hn ? hs / hn : NaN, holderSe: hn ? 0.48 / Math.sqrt(hn) : NaN });
  }
  return out.sort((a, b) => Number(b.primary) - Number(a.primary) || a.team.localeCompare(b.team) || a.name.localeCompare(b.name));
}

/** Pairs of played rosters whose decks differ by exactly one card: the cleanest test of what a card does to a deck. */
export function oneCardPairs(rosters: RosterScore[]) {
  const out: { a: RosterScore; b: RosterScore; from: string; to: string }[] = [];
  const minus = (x: string[], y: string[]) => { const r = [...y]; return x.filter(c => { const i = r.indexOf(c); if (i < 0) return true; r.splice(i, 1); return false; }); };
  for (let i = 0; i < rosters.length; i++) for (let j = i + 1; j < rosters.length; j++) { const [a, b] = [rosters[i], rosters[j]]; if (a.deck.length !== b.deck.length || a.seats !== b.seats) continue; const x = minus(a.deck, b.deck), y = minus(b.deck, a.deck); if (x.length === 1) out.push({ a, b, from: x[0], to: y[0] }); }
  return out;
}

if (process.argv[1]?.endsWith("report.ts")) {
  const argv = process.argv.slice(2), flag = (n: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
  const every = readLedger(HOME) as Game[], epoch = flag("epoch");
  const rows = every.filter(g => (epoch ? g.epoch === epoch : isCurrent(g)) && (!flag("campaign") || g.campaign === flag("campaign")));
  const games = rows.filter(g => g.valid), rosters = scoreRosters(games), cards = scoreCards(games, rosters);
  const pct = (x: number) => (Number.isFinite(x) ? `${Math.round(100 * x)}%` : "-"), pts = (x?: number) => (x === undefined || !Number.isFinite(x) ? "-" : `${x >= 0 ? "+" : ""}${Math.round(100 * x)}`);
  const models: Record<string, number> = {}; for (const s of games.flatMap(g => g.seats)) { const m = s.servedModel ?? `${s.model} (exact id not recorded)`; models[m] = (models[m] ?? 0) + 1; }
  const hour = rows.filter(g => Date.now() - Date.parse(g.at) < 3_600_000).length, seatGames = rows.reduce((a, g) => a + g.seats.length, 0), all = flips(games);
  const share = (t: Team) => { const gs = games.filter(g => rosters.find(r => r.id === canon(g.roster))!.teams.includes(t)); return gs.filter(g => winners(g).includes(t)).length / Math.max(1, gs.length); };
  const md = [
    `# Balance scoreboard, ${new Date().toISOString().slice(0, 16)}Z (epoch ${epoch ?? HARNESS_EPOCH})`, "",
    `${games.length} valid games (${rows.length - games.length} invalid) of ${rosters.length} rosters, ${hour} in the last hour, about ${Math.round(seatGames * 0.089)}M seat tokens. Overall: Centaurs ${pct(share("centaur"))}, Werewolves ${pct(share("werewolf"))}, Pyre ${pct(share("pyre"))} of the games of decks that hold them; replays of the same night ended differently ${pct(all.flipped / Math.max(1, all.pairs))} of the time (${all.pairs} replays).`,
    `Seats: ${Object.entries(models).map(([m, n]) => `${m} ${n}`).join(", ")}.`, "",
    "## Rosters", "", "Best first, but by numbers only: which decks make interesting games is judged by reading them (docs/balance/README.md). Low and high: outside the range from the team's share of the players to an even share, give or take 8 points. Good = P(balanced) x follows. Follows: skewed games that the favoured team won, which takes both an open night and a skilful win. Sway: points by which a team wins more often with all the strong players than against them, pulled to the average while games are few (details and intervals: sim/balance/skill.ts). P(balanced) and flips are pulled to the average roster as strongly as the ledger asks (sim/balance/prior.ts), so rows differ less than their raw shares.", "",
    "| roster | name | seats | games | Centaur | Werewolf | Pyre | P(balanced) | flips | follows | sway | good |", "|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...rosters.map(r => `| ${r.id} | ${r.name} | ${r.seats} | ${r.n} | ${TEAMS.map(t => { const i = r.teams.indexOf(t); if (i < 0) return ""; const x = r.wins[t] / r.n, [lo, hi] = fairRange(r.deck, r.teams)[i]; return `${pct(x)}${x < lo ? " low" : x > hi ? " high" : ""}`; }).join(" | ")} | ${pct(r.pBalanced)} | ${+r.flipped.toFixed(1)}/${r.pairs} | ${r.followed}/${r.skewed} | ${pts(r.sway)} | ${r.good.toFixed(2)} |`), "",
    "## Cards", "", "Shift: how many points each team's win share moves when the card is dealt to a player instead of lying in the centre (same roster). Holder: points by which the player dealt it wins more or less often than an average seat. Both with one standard error; under two standard errors is noise.", "",
    "| card | team | in rosters | of them balanced | dealt / centre | Centaur | Werewolf | Pyre | +- | holder | +- |", "|---|---|---|---|---|---|---|---|---|---|---|",
    ...cards.map(c => `| ${c.name}${c.primary ? "" : " (extended)"} | ${c.team} | ${c.rosters} | ${c.good} | ${c.dealt} / ${c.centre} | ${TEAMS.map(t => pts(c.shift[t])).join(" | ")} | ${pts(c.se).replace("+", "")} | ${pts(c.holder)} | ${pts(c.holderSe).replace("+", "")} |`), "",
    `Primary cards in no roster played: ${PRIMARY_ROLES.filter(r => !cards.some(c => c.id === r.id)).map(r => r.name).join(", ") || "none"}.`, "",
    "## One-card changes", "", "| change | from | to | Centaur | Werewolf | Pyre | games |", "|---|---|---|---|---|---|---|",
    ...oneCardPairs(rosters).map(p => `| ${ROLE[p.from as RoleId]?.name ?? p.from} -> ${ROLE[p.to as RoleId]?.name ?? p.to} | ${p.a.id} | ${p.b.id} | ${TEAMS.map(t => pts((p.b.wins[t] ?? 0) / p.b.n - (p.a.wins[t] ?? 0) / p.a.n)).join(" | ")} | ${p.a.n} / ${p.b.n} |`), "",
  ].join("\n");
  console.log(md);
  if (argv.includes("--write")) { writeFileSync(`${HOME}/balance.md`, md); writeFileSync(`${HOME}/balance.json`, JSON.stringify({ at: new Date().toISOString(), rosters, cards }, null, 1)); }
}
