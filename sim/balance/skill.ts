/**
 * How far does skill decide the game? (docs/balance/SKILL.md)
 *
 *   npx tsx sim/balance/skill.ts [--epoch gym-3] [--campaign ID] [--pair opus,haiku] [--write]    --write: $GYM_HOME/skill.md
 *
 * Skill is the model tier of the player in a seat. Every measure uses the team each player is on once the night is over.
 *  - Sway: how many points more often a team wins when it has all the strong players than when its opponents have them, on
 *    average over the roster's teams. 0: who is cleverer does not matter. 100: the cleverer side always wins. Fitted to
 *    every game, because every game with mixed tiers says something about it; games dealt on purpose say most.
 *  - Skewed games: one team all on the strong tier, everyone else on the weak one, each team favoured in turn on the same
 *    deal and night (sim/gym/cli.ts, campaign field `skew`). Their raw counts are shown beside the fit.
 *  - Finding: how often a Centaur votes for the Werewolf team, by tier, against what a random vote would give. One vote is
 *    one observation, so it shows a difference long before the wins do.
 */
import { writeFileSync } from "node:fs";
import { ROLE, ROLES, type RoleDef } from "../../shared/roles.ts";
import { NIGHT_ACTION } from "../../shared/nightActions.ts";
import { HARNESS_EPOCH, HOME, isCurrent } from "../gym/epoch.ts";
import { canon, cholSolve, drawKey, readLedger, type Row } from "../gym/joint.ts";
import { votedSeat } from "./predict-math.ts";

export const TIERS = ["haiku", "sonnet", "opus"] as const;
export type Tier = typeof TIERS[number];
/** A skewed game's deal of tiers: `team` (at the end of the night) played on `strong`, everyone else on `weak`. */
export interface Arm { team: string; strong: Tier; weak: Tier }
/** A ledger row as skill reads it. `dawn`: the seat's team when the night ended, kept where tiers were dealt by team. */
export type SkillGame = Row & { deck?: string[]; fingerprint?: string | null; arm?: Arm; seats: (Row["seats"][number] & { dealt: string; votedFor?: unknown; dawn?: string })[] };

const TEAMS = ["centaur", "werewolf", "pyre"];
const key = (t: string | undefined) => (t ?? "").toLowerCase().split(" ")[0];
const winners = (g: SkillGame) => new Set([...(g.winningTeam && g.winningTeam !== "nobody" ? [g.winningTeam] : []), ...(g.pyreWon ? ["pyre"] : [])]);
const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));
const sideOf = (s: SkillGame["seats"][number]) => key(s.dawn ?? s.team);
const teamsIn = (g: SkillGame) => TEAMS.filter(t => g.seats.some(s => sideOf(s) === t));
/** A seeded generator, so that the same ledger always gives the same report. */
const rng = (seed: number) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);

// ───────────── the fit ─────────────

/** One team of one game: did it win, and how many more of its seats than of the others' were on Opus, and on Haiku. */
interface Obs { game: number; roster: string; team: string; won: number; opus: number; haiku: number }
function observations(games: SkillGame[]): Obs[] {
  return games.flatMap((g, game) => {
    const w = winners(g);
    return teamsIn(g).flatMap(team => {
      const own = g.seats.filter(s => sideOf(s) === team), rest = g.seats.filter(s => sideOf(s) !== team);
      if (!rest.length) return [];
      const more = (m: Tier) => mean(own.map(s => Number(s.model === m))) - mean(rest.map(s => Number(s.model === m)));
      return [{ game, roster: canon(g.roster), team, won: Number(w.has(team)), opus: more("opus"), haiku: more("haiku") }];
    });
  });
}

/** Penalised logistic regression. Rows are sparse [column, value] lists; each coefficient is pulled to `prior` by `pen`. */
function logistic(rows: { x: [number, number][]; y: number; w?: number }[], pen: number[], prior: number[]) {
  const p = pen.length, b = Float64Array.from(prior); let H = new Float64Array(p * p);
  for (let it = 0; it < 40; it++) {
    H = new Float64Array(p * p); const g = new Float64Array(p);
    for (let j = 0; j < p; j++) { H[j * p + j] = pen[j]; g[j] = pen[j] * (prior[j] - b[j]); }
    for (const r of rows) {
      const w = r.w ?? 1; if (!w) continue;
      const mu = sigmoid(r.x.reduce((a, [c, v]) => a + b[c] * v, 0));
      for (const [c, v] of r.x) { g[c] += w * (r.y - mu) * v; for (const [d, u] of r.x) H[c * p + d] += w * mu * (1 - mu) * v * u; }
    }
    const step = cholSolve(H, g, p); let most = 0;
    for (let j = 0; j < p; j++) { b[j] += Math.max(-2, Math.min(2, step[j])); most = Math.max(most, Math.abs(step[j])); }
    if (most < 1e-6) break;
  }
  return { b, H };
}
/** Standard deviation of coefficient `j` around its estimate. */
const sdOf = (H: Float64Array, j: number, p: number) => { const e = new Float64Array(p); e[j] = 1; return Math.sqrt(cholSolve(H, e, p)[j]); };

export interface Est { x: number; lo: number; hi: number }
/** `weight`: how much skill counts in this roster, 1 = as in the average one. */
export interface RosterSkill { roster: string; games: number; skewed: number; weight: number; weightSd: number; sway: Est; teams: Record<string, number> }
export interface SkillFit { games: number; tiers: Record<Tier, { seats: number; value: number; sd: number }>; rosters: RosterSkill[]; sway: Est; /** Do rosters differ in how much skill counts? Chi-square statistic and its degrees of freedom. */ differ: { q: number; df: number } }

/** How far a roster's skill weight is expected to stray from the average one (SD), before its own games are seen. */
const WEIGHT_SD = 0.5;
export function fitSkill(games: SkillGame[], pair: [Tier, Tier] = ["opus", "haiku"]): SkillFit {
  const obs = observations(games), cols = new Map<string, number>(), pen: number[] = [];
  const col = (k: string, l: number) => { let i = cols.get(k); if (i === undefined) { i = cols.size; cols.set(k, i); pen.push(l); } return i; };
  const cOpus = col("opus", 0.05), cHaiku = col("haiku", 0.05);
  const rows = obs.map(o => ({ y: o.won, x: [[cOpus, o.opus], [cHaiku, o.haiku], [col(`base:${o.team}`, 1e-4), 1], [col(`${o.roster}:${o.team}`, 1), 1]] as [number, number][] }));
  const { b, H } = logistic(rows, pen, pen.map(() => 0)), p = pen.length;
  const strength: Record<Tier, number> = { haiku: b[cHaiku], sonnet: 0, opus: b[cOpus] };
  // The gap between the two tiers, with its uncertainty (Sonnet is the zero point of the scale).
  const c = new Float64Array(p); for (const [t, s] of [[pair[0], 1], [pair[1], -1]] as const) if (t !== "sonnet") c[t === "opus" ? cOpus : cHaiku] += s;
  const cov = cholSolve(H, c, p), gap = strength[pair[0]] - strength[pair[1]], gapSd = Math.sqrt(c.reduce((a, v, j) => a + v * cov[j], 0));
  const seats: Record<Tier, number> = { haiku: 0, sonnet: 0, opus: 0 }; for (const s of games.flatMap(g => g.seats)) if (s.model in seats) seats[s.model as Tier]++;

  let q = 0, df = 0;
  const ids = [...new Set(obs.map(o => o.roster))];
  const rosters = ids.map((roster): RosterSkill => {
    const mine = obs.filter(o => o.roster === roster), gs = games.filter(g => canon(g.roster) === roster), teams = TEAMS.filter(t => mine.some(o => o.team === t));
    const z = (o: Obs) => b[cOpus] * o.opus + b[cHaiku] * o.haiku, base = teams.map(t => b[cols.get(`base:${t}`)!]);
    // This roster's own skill weight, beside its own team shares.
    const f = logistic(mine.map(o => ({ y: o.won, x: [[0, z(o)], [1 + teams.indexOf(o.team), 1]] as [number, number][] })), [1 / WEIGHT_SD ** 2, ...teams.map(() => 1)], [1, ...base]);
    const n = teams.length + 1, weight = f.b[0], weightSd = sdOf(f.H, 0, n);
    const at = (w: number, d: number) => mean(teams.map((_, i) => sigmoid(f.b[1 + i] + w * d) - sigmoid(f.b[1 + i] - w * d)));
    // Score test of "this roster weighs skill like the average one", its variance taken over whole games.
    const byGame = new Map<number, number>();
    for (const o of mine) byGame.set(o.game, (byGame.get(o.game) ?? 0) + z(o) * (o.won - sigmoid(z(o) + b[cols.get(`base:${o.team}`)!] + b[cols.get(`${roster}:${o.team}`)!])));
    const u = [...byGame.values()], v = u.reduce((a, x) => a + x * x, 0); if (u.length >= 8 && v > 0) { q += u.reduce((a, x) => a + x, 0) ** 2 / v; df++; }
    const spread = 1.645 * Math.hypot(weightSd * gap, weight * gapSd);
    return { roster, games: gs.length, skewed: gs.filter(g => g.arm).length, weight, weightSd, teams: Object.fromEntries(teams.map((t, i) => [t, sigmoid(f.b[1 + i] + weight * gap) - sigmoid(f.b[1 + i] - weight * gap)])),
      sway: { x: at(weight, gap), lo: at(1, weight * gap - spread), hi: at(1, weight * gap + spread) } };
  }).sort((a, b) => b.sway.x - a.sway.x);
  // The average roster: each counted by its games.
  const all = (d: number) => obs.reduce((a, o) => { const m = b[cols.get(`base:${o.team}`)!] + b[cols.get(`${o.roster}:${o.team}`)!]; return a + sigmoid(m + d) - sigmoid(m - d); }, 0) / Math.max(1, obs.length);
  return { games: games.length, tiers: { haiku: { seats: seats.haiku, value: strength.haiku, sd: sdOf(H, cHaiku, p) }, sonnet: { seats: seats.sonnet, value: 0, sd: 0 }, opus: { seats: seats.opus, value: strength.opus, sd: sdOf(H, cOpus, p) } }, rosters, sway: { x: all(gap), lo: all(gap - 1.645 * gapSd), hi: all(gap + 1.645 * gapSd) }, differ: { q, df } };
}

// ───────────── the skewed games themselves ─────────────

export interface Skewed { games: number; /** Per team: wins and games when it was the strong team, and when another was. */ teams: Record<string, { strong: [number, number]; weak: [number, number] }>; /** Average over the teams of the difference in win rate, and its standard error. */ sway: number; se: number }
/** Straight counts from the skewed games: no model, so no assumption, but little to go on in one roster. */
export function skewed(games: SkillGame[]): Skewed {
  const teams: Skewed["teams"] = {}; const mine = games.filter(g => g.arm);
  for (const g of mine) { const w = winners(g); for (const t of teamsIn(g)) { const c = (teams[t] ??= { strong: [0, 0], weak: [0, 0] })[g.arm!.team === t ? "strong" : "weak"]; c[0] += Number(w.has(t)); c[1]++; } }
  // A team that was never strong, or never weak, says nothing yet. The variance uses one added win and loss, so 3 of 3 is not certainty.
  const full = Object.values(teams).filter(t => t.strong[1] && t.weak[1]), rate = ([w, n]: [number, number]) => w / n, v = ([w, n]: [number, number]) => { const p = (w + 1) / (n + 2); return p * (1 - p) / n; };
  return { games: mine.length, teams, sway: full.length ? mean(full.map(t => rate(t.strong) - rate(t.weak))) : NaN, se: full.length ? Math.sqrt(full.reduce((a, t) => a + v(t.strong) + v(t.weak), 0)) / full.length : NaN };
}

/** Skewed games of the average roster that a roster's follow rate is mixed with. */
export const FOLLOW_WEIGHT = 40;
export interface Follows { won: number; games: number; /** The rate to expect if it did not matter who is clever. */ even: number; /** Nights on which every team was favoured, by how many of them won: "2 of 3". */ nights: Record<string, number> }
/** How often the favoured team won: the plainest reading of a skewed game. On a night that the talk can settle for any team,
 * and that the cleverer side wins, it is 100%; on one settled by the deal, or by a coin, about one over the number of teams.
 * So it asks for both things a good night has. */
export function follows(games: SkillGame[]): Follows {
  const mine = games.filter(g => g.arm), won = (g: SkillGame) => winners(g).has(g.arm!.team), nights: Record<string, number> = {};
  const by = new Map<string, SkillGame[]>(); for (const g of mine) { const k = `${drawKey(g)}/${g.fingerprint ?? ""}`; (by.get(k) ?? by.set(k, []).get(k)!).push(g); }
  for (const gs of by.values()) {
    const teams = teamsIn(gs[0]), first = teams.map(t => gs.find(g => g.arm!.team === t));
    if (first.every(g => g)) { const k = `${first.filter(g => won(g!)).length} of ${teams.length}`; nights[k] = (nights[k] ?? 0) + 1; }
  }
  return { won: mine.filter(won).length, games: mine.length, even: mean(mine.map(g => { const ts = teamsIn(g), w = winners(g); return ts.filter(t => w.has(t)).length / ts.length; })), nights };
}

/** How often two games of one night end differently: with the strong team changed, against the same kind of deal of tiers. */
export function swing(games: SkillGame[]): { changed: { pairs: number; flipped: number }; same: { pairs: number; flipped: number } } {
  const by = new Map<string, SkillGame[]>(); for (const g of games) { const k = `${drawKey(g)}/${g.fingerprint ?? ""}`; (by.get(k) ?? by.set(k, []).get(k)!).push(g); }
  const out = { changed: { pairs: 0, flipped: 0 }, same: { pairs: 0, flipped: 0 } };
  for (const gs of by.values()) for (let i = 0; i < gs.length; i++) for (let j = i + 1; j < gs.length; j++) {
    const a = gs[i].arm, b = gs[j].arm; if (!a !== !b) continue;
    const c = out[a && b && a.team !== b.team ? "changed" : "same"]; c.pairs++; if ([...winners(gs[i])].join() !== [...winners(gs[j])].join()) c.flipped++;
  }
  return out;
}

// ───────────── finding the Werewolf team ─────────────

const roots = (r: RoleDef) => (r.night ?? []).filter(a => !NIGHT_ACTION[a]?.group).map(a => NIGHT_ACTION[a]?.mirrors ?? a).join();
/** The Centaur cards a card of another team mirrors: it does the very same thing at night, whether or not it also looks alike. */
export const mirrorsOf = (r: RoleDef): string[] => (r.team === "centaur" ? [] : ROLES.filter(c => c.team === "centaur" && roots(r) !== "" && roots(r) === roots(c)).map(c => c.id));
const idByName = new Map(ROLES.map(r => [r.name, r.id]));

export interface Finding { votes: number; hit: number; chance: number }
/** Votes of players who were Centaurs all along, by tier, in games with a Werewolf-team player to find. */
export function finding(games: SkillGame[]): Partial<Record<Tier, Finding>> {
  const acc: Partial<Record<Tier, { n: number; hit: number; chance: number }>> = {};
  for (const g of games) for (const s of g.seats) {
    const v = votedSeat(s.votedFor), wolves = g.seats.filter(o => o.seat !== s.seat && key(o.team) === "werewolf").length;
    if (v === null || !wolves || key(s.team) !== "centaur" || ROLE[idByName.get(s.dealt) ?? ""]?.team !== "centaur" || !TIERS.includes(s.model as Tier)) continue;
    const a = (acc[s.model as Tier] ??= { n: 0, hit: 0, chance: 0 }); a.n++; a.hit += Number(key(g.seats.find(o => o.seat === v)?.team) === "werewolf"); a.chance += wolves / (g.seats.length - 1);
  }
  return Object.fromEntries(Object.entries(acc).map(([t, a]) => [t, { votes: a.n, hit: a.hit / a.n, chance: a.chance / a.n }]));
}
/** The strong tier's hit rate less the weak tier's, with a standard error from resampling whole games. */
export function findingGap(games: SkillGame[], [strong, weak]: [Tier, Tier], runs = 200): { x: number; se: number } {
  const gap = (gs: SkillGame[]) => { const f = finding(gs); return f[strong] && f[weak] ? f[strong]!.hit - f[weak]!.hit : NaN; };
  const r = rng(5), bs = Array.from({ length: runs }, () => gap(games.map(() => games[Math.floor(r() * games.length)]))).filter(Number.isFinite), m = mean(bs);
  return { x: gap(games), se: Math.sqrt(mean(bs.map(x => (x - m) ** 2))) };
}
/** What the Werewolf team was dealt, at its most like a Centaur card of the deck: a mirror (the same night), a disguise (looks
 * like one but has another night: the Pale Foal), neither, or nothing. */
export function imposters(g: SkillGame): "mirror" | "disguise" | "other" | "none" {
  const dealt = g.seats.map(s => ROLE[idByName.get(s.dealt) ?? ""]).filter(r => r?.team === "werewolf"), deck = new Set(g.deck ?? []);
  return !dealt.length ? "none" : dealt.some(r => mirrorsOf(r).some(c => deck.has(c))) ? "mirror" : dealt.some(r => r.looksAs && deck.has(r.looksAs)) ? "disguise" : "other";
}

// ───────────── report ─────────────

if (process.argv[1]?.endsWith("skill.ts")) {
  const argv = process.argv.slice(2), flag = (n: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };
  const epoch = flag("epoch");
  const games = (readLedger(HOME) as SkillGame[]).filter(g => g.valid && (epoch ? g.epoch === epoch : isCurrent(g)) && (!flag("campaign") || g.campaign === flag("campaign")));
  if (!games.length) { console.log("No games of this epoch yet (name an older one with --epoch gym-2)."); process.exit(0); }
  const has = (t: Tier) => games.some(g => g.seats.some(s => s.model === t)), pair = (flag("pair")?.split(",") ?? ["opus", has("haiku") ? "haiku" : "sonnet"]) as [Tier, Tier];
  const f = fitSkill(games, pair), raw = skewed(games), fo = follows(games), sw = swing(games), pct = (x: number) => (Number.isFinite(x) ? `${Math.round(100 * x)}%` : "-"), pts = (x: number) => (Number.isFinite(x) ? `${x >= 0 ? "+" : ""}${Math.round(100 * x)}` : "-"), rate = (x: { pairs: number; flipped: number }) => (x.pairs ? `${pct(x.flipped / x.pairs)} of ${x.pairs}` : "none yet");
  const found = (gs: SkillGame[]) => { const x = finding(gs), gap = findingGap(gs, pair); return `${gs.length} | ${TIERS.map(t => (x[t] ? `${pct(x[t]!.hit)} (${x[t]!.votes})` : "-")).join(" | ")} | ${pct(mean(Object.values(x).map(y => y!.chance)))} | ${pts(gap.x)} +- ${pts(gap.se).replace("+", "")}`; };
  const count = ([w, n]: [number, number]) => (n ? `${w}/${n}` : "-");
  const md = [
    `# How far skill decides, ${new Date().toISOString().slice(0, 16)}Z (epoch ${epoch ?? HARNESS_EPOCH})`, "",
    `${games.length} games, ${raw.games} of them skewed. Strong is ${pair[0]}, weak is ${pair[1]}. Seats: ${TIERS.map(t => `${t} ${f.tiers[t].seats}`).join(", ")}.`, "",
    `**Sway ${pts(f.sway.x)} points** (90% interval ${pts(f.sway.lo)} to ${pts(f.sway.hi)}): how much more often a team wins with all the strong players than against them, in the average roster. Strength, with Sonnet at 0: ${(["haiku", "opus"] as const).filter(has).map(t => `${t} ${f.tiers[t].value.toFixed(2)} +- ${f.tiers[t].sd.toFixed(2)}`).join(", ")} (log odds for a whole team).`, "",
    `Two games of one night ended differently: ${rate(sw.changed)} pairs when the strong team changed, ${rate(sw.same)} pairs when it did not (mixed tables included). The difference is skill; the rest is how the talk happened to go.`, "",
    `Do rosters differ in sway? Chi-square ${f.differ.q.toFixed(0)} on ${f.differ.df} degrees of freedom: about equal means these games cannot tell them apart, and the order below is mostly chance.`, "",
    ...(raw.games ? ["## Skewed games, counted", "",
    `**The favoured team won ${fo.won} of ${fo.games} (${pct(fo.won / fo.games)})**; ${pct(fo.even)} if it did not matter who is clever. Nights on which every team had its turn, by how many of them won: ${Object.entries(fo.nights).sort().map(([k, n]) => `${k}: ${n}`).join(", ") || "none yet"}. By weak tier: ${TIERS.map(t => [t, follows(games.filter(g => g.arm?.weak === t))] as const).filter(([, y]) => y.games).map(([t, y]) => `${t} ${y.won}/${y.games}`).join(", ") || "none"}.`, "", "| team | wins when strong | wins when another is strong |", "|---|---|---|", ...TEAMS.filter(t => raw.teams[t]).map(t => `| ${t} | ${count(raw.teams[t].strong)} | ${count(raw.teams[t].weak)} |`), "", `Average difference ${pts(raw.sway)} +- ${pts(raw.se).replace("+", "")} points.`, ""] : []),
    "## Rosters", "", "Weight: 1 is the average roster; pulled towards 1 while games are few. Skewed counts: wins when strong, then wins when another team is.", "",
    "| roster | games | skewed | sway | 90% interval | weight | Centaur | Werewolf | Pyre |", "|---|---|---|---|---|---|---|---|---|",
    ...f.rosters.map(r => { const s = skewed(games.filter(g => canon(g.roster) === r.roster)); return `| ${r.roster} | ${r.games} | ${r.skewed} | ${pts(r.sway.x)} | ${pts(r.sway.lo)} to ${pts(r.sway.hi)} | ${r.weight.toFixed(2)} +- ${r.weightSd.toFixed(2)} | ${TEAMS.map(t => (r.teams[t] === undefined ? "" : `${pts(r.teams[t])}${s.teams[t] ? ` (${count(s.teams[t].strong)}, ${count(s.teams[t].weak)})` : ""}`)).join(" | ")} |`; }), "",
    "## Finding the Werewolf team", "", `Share of Centaur votes that land on the Werewolf team, by tier (votes counted). Gap: ${pair[0]} less ${pair[1]}, one standard error. A mirror is a Werewolf-team card that does just what a Centaur card of the deck does at night (Moonsage and Sage); a disguise only looks like one (Pale Foal and Foal).`, "",
    `| games | n | ${TIERS.join(" | ")} | random vote | gap |`, "|---|---|---|---|---|---|---|",
    `| all | ${found(games)} |`, ...(["mirror", "disguise", "other"] as const).map(k => `| ${{ mirror: "a mirror among the imposters", disguise: "a disguise, no mirror", other: "imposters of neither kind" }[k]} | ${found(games.filter(g => imposters(g) === k))} |`), "",
  ].join("\n");
  console.log(md);
  if (argv.includes("--write")) writeFileSync(`${HOME}/skill.md`, md);
}
