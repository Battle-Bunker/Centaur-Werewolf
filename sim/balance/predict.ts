/**
 * Rival predictors of a roster's statistical profile (procedure: docs/gym/PREDICT.md).
 *
 *   npx tsx sim/balance/predict.ts brief --batch ID --rosters A,B [--models opus,sonnet] [--principles a,b] [--backtest] [--epoch E]
 *        writes one self-contained brief per principle x model, prints one subagent launch line each (model<TAB>prompt)
 *   npx tsx sim/balance/predict.ts register --batch ID
 *        validates the answers, appends them to the ledger with the statistical predictors and the ensembles, and
 *        prints the ranking of the rosters by predicted balance
 *   npx tsx sim/balance/predict.ts refresh [--rosters A,B]
 *        recombines the registered predictions with what later results taught about each predictor (run it between
 *        rounds) and rewrites $GYM_HOME/predictions-rank.json, the scheduler's prior: {roster: chance of balanced}
 *   npx tsx sim/balance/predict.ts score [--out FILE] [--json FILE]
 *        scores every registered prediction on games recorded after it and rewrites $GYM_HOME/predictions.md
 *   npx tsx sim/balance/predict.ts import-candidates
 *        registers the ranges of docs/research/roster-candidates.json, dated when they were committed
 *
 * Principles: gym/predictors/<id>.md. Rows: $GYM_HOME/ledger/predictions/<session>.jsonl, append-only.
 * A prediction is scored only on valid games of its epoch recorded AFTER it was registered. `--backtest` predictions
 * (made for games that already exist, by predictors that were not shown them) are scored on all of them and are always
 * labelled as backtests.
 */
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { ROLE } from "../../shared/roles.ts";
import { describeRules, rulesOf } from "../../shared/settings.ts";
import { describeOrder } from "../../shared/nightOrder.ts";
import { playerPrompt } from "../../shared/aiPrompt.ts";
import { canon, readLedger, type Row } from "../gym/joint.ts";
import { skewed, type SkillGame } from "./skill.ts";
import { intervalScore, observe as observeGames, density, logScore, similarity, gp, calibrate, METRICS, type Metric, type Obs, type Guess } from "./predict-math.ts";

const REPO = resolve(new URL("../..", import.meta.url).pathname);
const HOME = resolve(process.env.GYM_HOME ?? "/mnt/project-files/gym");
const SESSION = process.env.GYM_SESSION ?? (process.env.CLAUDE_CODE_SESSION_ID ?? `s${process.pid}`).slice(-12);
/** Briefs live outside the repository, so a predictor has no reason to look anywhere near results. */
const WORK = process.env.PREDICT_DIR ?? "/tmp/predict";
const argv = process.argv.slice(2);
const flag = (n: string, d?: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const has = (n: string) => argv.includes(`--${n}`);
const readJson = <T>(f: string): T => JSON.parse(readFileSync(f, "utf8"));
const pct = (x: number) => `${Math.round(100 * x)}%`;
const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length);

interface Roster { id: string; name?: string; deck: string[]; center: number; rules: Record<string, unknown>; mustDeal?: Record<string, string[]>; sameAs?: string }
interface Principle { id: string; rev: number; name: string; evidence?: string; control?: boolean; retired?: boolean; text: string }
/** One prediction of one roster by one predictor. `by` is the author: principle@rev/model, or a statistical predictor. */
interface Prediction { v: 1; id: string; at: string; session: string; batch: string; by: string; principle: string; model: string; roster: string; epoch: string | null; /** Role versions the predictor was told about: games of other versions do not count. */ roleKey?: string; backtest?: boolean; metrics: Partial<Record<Metric, Guess>>; reason?: string }
interface Manifest { batch: string; rosters: string[]; epoch: string; backtest: boolean; seats: { principle: string; rev: number; model: string; answer: string }[] }

// ───────────── definitions ─────────────
export function roster(id: string): Roster {
  const local = `${REPO}/gym/rosters/${id}.json`, shared = `${HOME}/rosters/${id}.json`;
  const r = readJson<Partial<Roster>>(existsSync(local) ? local : shared);
  if (!r.deck) throw new Error(`${id}: predictors need an explicit deck in its roster file`);
  return { id, name: r.name, deck: r.deck, center: r.center ?? 3, rules: r.rules ?? {}, mustDeal: r.mustDeal };
}
function principles(): Principle[] {
  const dir = `${REPO}/gym/predictors`;
  return readdirSync(dir).filter(f => f.endsWith(".md")).sort().map(f => {
    const [, head, text] = readFileSync(`${dir}/${f}`, "utf8").match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/)!;
    const h = Object.fromEntries(head.split("\n").map(l => { const i = l.indexOf(":"); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }));
    return { id: h.id, rev: Number(h.rev), name: h.name, evidence: h.evidence, control: h.control === "true", retired: h.retired === "true", text: text.trim() };
  }).filter(p => !p.retired);
}
/** Fewest skewed games before a roster's sway is read. */
const MIN_SKEWED = 6;
/** The observed profile, with sway from the skewed games once every team has been both strong and weak. */
function observe(games: Row[]): Obs {
  const o = observeGames(games), s = skewed(games as SkillGame[]), teams = Object.values(s.teams);
  if (s.games >= MIN_SKEWED && teams.every(t => t.strong[1] && t.weak[1])) o.at.sway = { x: s.sway, se: s.se };
  return o;
}
const hasPyre = (deck: string[]) => deck.some(r => ROLE[r]?.team === "pyre");
const metricsFor = (deck: string[]): Metric[] => METRICS.filter(m => m !== "pyre" || hasPyre(deck));
const predictions = (): Prediction[] => {
  const dir = `${HOME}/ledger/predictions`;
  if (!existsSync(dir)) return [];
  // The first row with an id wins: a prediction cannot be replaced after the fact.
  const seen = new Map<string, Prediction>();
  for (const p of readdirSync(dir).filter(f => f.endsWith(".jsonl")).flatMap(f => readFileSync(`${dir}/${f}`, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l) as Prediction)).sort((a, b) => a.at.localeCompare(b.at))) if (!seen.has(p.id)) seen.set(p.id, p);
  return [...seen.values()];
};
function append(rows: Prediction[]) {
  mkdirSync(`${HOME}/ledger/predictions`, { recursive: true });
  if (rows.length) appendFileSync(`${HOME}/ledger/predictions/${SESSION}.jsonl`, rows.map(r => JSON.stringify(r)).join("\n") + "\n");
}

// ───────────── the brief ─────────────
function rng(seed: string) { let h = 2166136261; for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }
function deal(r: Roster, rand: () => number): string[] {
  for (;;) {
    const d = [...r.deck];
    for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    const held = d.slice(r.center);
    if (Object.values(r.mustDeal ?? {}).every(roles => roles.some(x => held.includes(x)))) return d;
  }
}
/** Shapes of the deal (seats per team, Werewolves, Phoenix) with their frequency, by 20,000 seeded shuffles. */
function dealShapes(r: Roster): string[] {
  const rand = rng(`shapes/${r.id}`), n = 20000, count = new Map<string, number>(), pyre = hasPyre(r.deck);
  for (let k = 0; k < n; k++) {
    const held = deal(r, rand).slice(r.center);
    const on = (t: string) => held.filter(x => ROLE[x].team === t).length;
    const lone = on("loner");
    const key = `${held.filter(x => ROLE[x].tags.includes("wolf")).length} counting as Werewolves, seats: ${on("centaur")} Centaur / ${on("werewolf")} Werewolf team${pyre ? ` / ${on("pyre")} Pyre, Phoenix ${held.some(x => ROLE[x].tags.includes("phoenix")) ? "held" : "in the centre"}` : ""}${lone ? ` / ${lone} loner` : ""}`;
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]).filter(([, c]) => c / n >= 0.01).map(([k, c]) => `- ${pct(c / n)}: ${k}`);
}
function describeRoster(id: string): string {
  const r = roster(id), order = describeOrder(r.deck), rand = rng(`sample/${id}`);
  const copies = new Map<string, number>(); for (const x of r.deck) copies.set(x, (copies.get(x) ?? 0) + 1);
  const special = describeRules(rulesOf(r.rules)).filter(x => !x.isDefault);
  return [
    `# Roster ${id}: ${r.deck.length - r.center} players, ${r.center} cards in the centre`,
    `Deck: ${[...copies].map(([x, n]) => `${ROLE[x].name}${n > 1 ? ` x${n}` : ""}`).join(", ")}.`,
    `Settings that differ from the default: ${special.length ? special.map(x => `${x.title}: ${x.means}`).join(" ") : "none"}`,
    ...(r.mustDeal ? [`Dealt for certain: ${Object.entries(r.mustDeal).map(([t, xs]) => `${t}: one of ${xs.map(x => ROLE[x].name).join(", ")}`).join("; ")}.`] : []),
    `Night order: ${order.turns.map(t => `${t.position}. ${t.action.name} (${t.performers.map(x => ROLE[x].name).join(", ")})`).join("; ")}.`,
    "Deal shapes, before the night:", ...dealShapes(r),
    "Sample deals (seat 0 first, then the centre):",
    ...Array.from({ length: 6 }, () => { const d = deal(r, rand); return `- ${d.slice(r.center).map(x => ROLE[x].name).join(", ")} | centre: ${d.slice(0, r.center).map(x => ROLE[x].name).join(", ")}`; }),
  ].join("\n");
}
function gameRules(): string {
  const src = readFileSync(`${REPO}/convex/agent.ts`, "utf8"), from = src.indexOf("export const RULES = `") + 22;
  return src.slice(from, src.indexOf("Writing your night rules", from)).trim();
}
/** Everything all predictors share: rules, how the games are run, role texts. No result of any game. */
function background(ids: string[]): string {
  const roles = [...new Set(ids.flatMap(i => roster(i).deck))].sort();
  return [
    "# The game", gameRules(),
    "\n# Default settings", ...describeRules(rulesOf({})).map(x => `- ${x.title}: ${x.means}`),
    "\n# How these games are played",
    "Every seat is a language model (each seat Claude Opus, Claude Sonnet or Claude Haiku, mixed at one table), with its own style of play. In about a third of the nights the models are dealt by team instead, by the teams as they stand when the night ends: one team is all Opus and everyone else all Haiku or all Sonnet, and the night is replayed with each team in turn as the strong one. The day is one live conversation of short messages: one seat speaks at a time, and whoever speaks has heard everything said before. Then everyone casts one vote. The night is planned by the harness: every night target is drawn at random among the legal ones, and the players then see what their own action showed them. Each fixed deal and night (a draw) is replayed several times with a fresh day and other players.",
    "\n# The guide every player gets", playerPrompt().text,
    "\n# The roles in these decks", ...roles.map(x => `- ${ROLE[x].name} (${ROLE[x].team} team): ${ROLE[x].rules}`),
  ].join("\n");
}
const METRIC_TEXT: Record<Metric, string> = {
  centaur: "share of games the Centaur team wins",
  werewolf: "share of games the Werewolf team wins",
  pyre: "share of games the Pyre wins (leave out for a deck without a Pyre). The three shares can sum to a little less or more than 1: nobody may win, or two teams together",
  flip: "chance that two games on the SAME draw end with different winners. 0: the deal decides everything. Two even teams with an open day give about 0.5, three about 0.65",
  accuracy: "share of the votes cast by Centaur-team players that land on a Werewolf-team player",
  pile: "share of all votes that go to the most-voted player, averaged over games",
  sway: "how much the cleverer side gains: a team's win share when it is the all-Opus team, minus its win share when another team is, averaged over the teams (weak side Haiku in half of these games, Sonnet in the other half). 0: it does not matter who is cleverer. 1: the cleverer side always wins. Give 0 or more",
};
function historyText(exclude: Set<string>, epochs: Set<string>): string {
  const games = readLedger(HOME).filter(g => g.valid && epochs.has(g.epoch));
  const ids = [...new Set(games.map(g => canon(g.roster)))].filter(id => !exclude.has(id));
  const rows = ids.flatMap(id => {
    let r: Roster; try { r = roster(id); } catch { return []; }
    // Games under today's rules where there are enough, older ones otherwise (marked).
    const mine = games.filter(g => canon(g.roster) === id), now = mine.filter(g => g.epoch === epochNow() && ((g as Row & { roleKey?: string }).roleKey ?? "") === roleKey(id)), old = now.length < 8, o = observe(old ? mine : now);
    return [`- ${id}${old && mine.some(g => g.epoch !== epochNow()) ? " [older rules]" : old && now.length < mine.length ? " [before a card changed]" : ""} (${r.deck.length - r.center} players; ${r.deck.map(x => ROLE[x]?.name ?? x).join(", ")}${Object.keys(r.rules).length ? `; settings ${JSON.stringify(r.rules)}` : ""}): ${o.games} games; ${metricsFor(r.deck).filter(m => o.at[m]).map(m => `${m} ${pct(o.at[m]!.x)} (+-${Math.round(100 * o.at[m]!.se)})`).join(", ")}`];
  });
  const stale = epochNow() !== "gym-1" && games.some(g => g.epoch === "gym-1");
  return rows.length ? ["# History: what other rosters did", `Same measures as you are asked for; +- is one standard error.${stale ? " Rosters marked [older rules] were mostly played before two rule changes: wolf allies now learn who the Werewolves are, and with nobody on the Werewolf team the Centaurs now win by eliminating a Kindler." : ""}`, ...rows].join("\n") : "";
}
/** The gym's current epoch, wherever the constant lives (sim/gym/epoch.ts, before 23 Dec sim/gym/cli.ts). */
function epochNow(): string {
  const at = ["epoch.ts", "cli.ts"].map(f => `${REPO}/sim/gym/${f}`).find(f => existsSync(f) && /HARNESS_EPOCH = "/.test(readFileSync(f, "utf8")))!;
  return flag("epoch") ?? readFileSync(at, "utf8").match(/HARNESS_EPOCH = "([^"]+)"/)![1];
}
/** Which version of its roles a deck has ("" = all at version 1), as the gym stamps its games (gym/role-versions.json). */
function roleKey(id: string): string {
  const f = `${REPO}/gym/role-versions.json`, v = existsSync(f) ? readJson<Record<string, number>>(f) : {};
  return [...new Set(roster(id).deck)].filter(r => (v[r] ?? 1) > 1).sort().map(r => `${r}@${v[r]}`).join(",");
}

function brief() {
  const batch = flag("batch"), ids = (flag("rosters") ?? "").split(",").filter(Boolean).map(canon);
  if (!batch || !ids.length) throw new Error("usage: brief --batch ID --rosters A,B [--models opus,sonnet] [--backtest]");
  const epoch = epochNow(), backtest = has("backtest"), dir = `${WORK}/${batch}`, played = new Set(readLedger(HOME).filter(g => g.valid && g.epoch === epoch).map(g => canon(g.roster)));
  if (existsSync(`${dir}/manifest.json`)) throw new Error(`batch ${batch} exists: choose a new id`);
  for (const id of ids) if (!backtest && played.has(id)) console.error(`note: ${id} already has games in ${epoch}; only later games will be scored`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/background.md`, background(ids));
  // Old epochs too: precedent is the principle that may use them. A roster under prediction is never in the history.
  const only = flag("principles")?.split(","), hist = historyText(new Set(ids), new Set(readLedger(HOME).map(g => g.epoch)));
  const m: Manifest = { batch, rosters: ids, epoch, backtest, seats: [] };
  const tables = ids.map(describeRoster).join("\n\n");
  for (const model of (flag("models") ?? "opus,sonnet").split(",")) for (const p of principles()) {
    if ((p.evidence === "history" && !hist) || (only && !only.includes(p.id))) continue;
    const answer = `${dir}/${p.id}-${model}.json`, file = `${dir}/${p.id}-${model}.md`;
    writeFileSync(file, [
      "You predict how a hidden-role game plays out with decks you have not seen played. Several predictors work on the same decks, each with a different principle; the point is to learn which principle predicts well, so follow yours faithfully and do not hedge toward what others would say.",
      `\n# Your principle: ${p.name}\n${p.text}`,
      ...(p.evidence === "history" ? [`\n${hist}`] : []),
      `\n# What to predict, for each roster\n${(Object.keys(METRIC_TEXT) as Metric[]).map(k => `- ${k}: ${METRIC_TEXT[k]}`).join("\n")}`,
      "For each give p (your best estimate of the long-run value), low and high (an 80% interval for it: right four times in five, not wider). All are numbers from 0 to 1. Scores reward estimates near the truth and intervals as narrow as you can honestly make them. Rosters are chosen to be different: do not give them all the same numbers unless your principle says so.",
      `\n# Fair play\nRead only this file and ${dir}/background.md. Do not open, list or search anything else (no repository, no other answers, no results, no web). Think it through yourself, briefly.`,
      `\n# Answer\nWrite this JSON with the Write tool to ${answer}, then reply with just "done":\n{"predictions": [{"roster": "<id>", "centaur": {"p": 0.0, "low": 0.0, "high": 0.0}, "werewolf": {...}, "pyre": {...}, "flip": {...}, "accuracy": {...}, "pile": {...}, "sway": {...}, "reason": "<one sentence: what your principle says decides this deck>"}]}\nOne entry per roster: ${ids.join(", ")}.`,
      `\n${tables}`,
    ].join("\n"));
    m.seats.push({ principle: p.id, rev: p.rev, model, answer });
    console.log(`${model}\tYou are a forecaster. Read ${file} and ${dir}/background.md in full, follow the first file exactly, and reply with just "done" at the end.`);
  }
  writeFileSync(`${dir}/manifest.json`, JSON.stringify(m, null, 1));
}

// ───────────── statistical predictors ─────────────
/** How far a win share may move when one card of the deck changes (standard deviation). */
const CARD_DOUBT = 0.1;
/** own-past: this deck did what it did before its cards changed. The predictor to beat when a rule changes. */
function ownPast(id: string, epoch: string): Prediction["metrics"] | null {
  const old = readLedger(HOME).filter(g => g.valid && g.epoch === epoch && canon(g.roster) === id && ((g as Row & { roleKey?: string }).roleKey ?? "") !== roleKey(id));
  if (old.length < MIN_GAMES) return null;
  const o = observe(old);
  return Object.fromEntries(metricsFor(roster(id).deck).flatMap(k => { const x = o.at[k]; if (!x) return []; const sd = Math.hypot(x.se, CARD_DOUBT); return [[k, { p: clamp(x.x), low: clamp(x.x - 1.28 * sd), high: clamp(x.x + 1.28 * sd) }]]; }));
}
/** Observed profiles of every roster except `exclude`; the current epoch counts first, older ones where it has nothing. */
function known(exclude: Set<string>, epoch: string): { deck: string[]; pyre: boolean; doubt: number; o: Obs }[] {
  const games = readLedger(HOME).filter(g => g.valid && !exclude.has(canon(g.roster)));
  return [...new Set(games.map(g => canon(g.roster)))].flatMap(id => {
    try {
      const mine = games.filter(g => canon(g.roster) === id), era = mine.filter(g => g.epoch === epoch), now = era.filter(g => ((g as Row & { roleKey?: string }).roleKey ?? "") === roleKey(id)), deck = roster(id).deck;
      const [use, doubt] = now.length >= 8 ? [now, 0] : era.length >= 8 ? [era, CARD_DOUBT] : [mine, 0.25];
      return [{ deck, pyre: hasPyre(deck), doubt, o: observe(use) }];
    } catch { return []; }
  });
}
/** base-rate: the average roster. similar-decks: a Gaussian process over deck overlap. Both leave the target roster out. */
function statistical(id: string, epoch: string): Record<"base-rate" | "similar-decks", Partial<Record<Metric, Guess>>> {
  const deck = roster(id).deck, pyre = hasPyre(deck), past = known(new Set([id]), epoch).filter(k => k.pyre === pyre);
  const flat: Record<Metric, number> = pyre ? { centaur: 0.33, werewolf: 0.33, pyre: 0.33, flip: 0.6, accuracy: 0.4, pile: 0.55, sway: 0.35 } : { centaur: 0.5, werewolf: 0.5, pyre: 0, flip: 0.45, accuracy: 0.45, pile: 0.6, sway: 0.35 };
  const out = { "base-rate": {} as Partial<Record<Metric, Guess>>, "similar-decks": {} as Partial<Record<Metric, Guess>> };
  for (const m of metricsFor(deck)) {
    const xs = past.filter(k => k.o.at[m]);
    // Precision-weighted mean with the flat guess as one pseudo-roster; the spread between rosters sets the interval.
    const w = xs.map(k => 1 / (0.12 ** 2 + k.doubt ** 2 + k.o.at[m]!.se ** 2)), w0 = 1 / 0.2 ** 2;
    const mu = (flat[m] * w0 + xs.reduce((a, k, i) => a + w[i] * k.o.at[m]!.x, 0)) / (w0 + w.reduce((a, b) => a + b, 0));
    const guess = (p: number, sd: number): Guess => ({ p: clamp(p), low: clamp(p - 1.28 * sd), high: clamp(p + 1.28 * sd) });
    out["base-rate"][m] = guess(mu, 0.14);
    const g = gp(xs.map(k => ({ k: similarity(deck, k.deck), y: k.o.at[m]!.x - mu, se: Math.hypot(k.o.at[m]!.se, k.doubt) })), xs.map(a => xs.map(b => similarity(a.deck, b.deck))), 0.14);
    out["similar-decks"][m] = guess(mu + g.mean, g.sd);
  }
  return out;
}
const clamp = (x: number) => Math.min(0.99, Math.max(0.01, x));

/** Combine several authors' guesses: weighted mean, and an interval from their average width plus their disagreement. */
function combine(gs: { g: Guess; w: number }[]): Guess {
  const W = gs.reduce((a, x) => a + x.w, 0), p = gs.reduce((a, x) => a + x.w * x.g.p, 0) / W;
  const v = gs.reduce((a, x) => a + x.w * (((x.g.high - x.g.low) / 2.56) ** 2 + (x.g.p - p) ** 2), 0) / W;
  return { p, low: clamp(p - 1.28 * Math.sqrt(v)), high: clamp(p + 1.28 * Math.sqrt(v)) };
}
const isJudge = (p: Prediction) => p.model === "opus" || p.model === "sonnet";
const authorOf = (p: Prediction) => `${p.principle}/${p.model}`;

// ───────────── register ─────────────
function register() {
  const batch = flag("batch"); if (!batch) throw new Error("usage: register --batch ID");
  const m = readJson<Manifest>(`${WORK}/${batch}/manifest.json`), at = new Date().toISOString(), rows: Prediction[] = [], had = new Set(predictions().map(p => p.id));
  const base = { v: 1 as const, at, session: SESSION, batch, epoch: m.epoch, ...(m.backtest ? { backtest: true } : {}) };
  for (const s of m.seats) {
    if (!existsSync(s.answer)) { console.error(`no answer: ${s.principle}/${s.model}`); continue; }
    let answers: Record<string, unknown>[]; try { answers = readJson<{ predictions: Record<string, unknown>[] }>(s.answer).predictions; } catch { console.error(`unreadable: ${s.answer}`); continue; }
    for (const id of m.rosters) {
      const a = answers.find(x => x.roster === id), metrics: Prediction["metrics"] = {};
      for (const k of metricsFor(roster(id).deck)) {
        const g = a?.[k] as Guess | undefined;
        if (g && [g.p, g.low, g.high].every(x => typeof x === "number" && x >= 0 && x <= 1) && g.low <= g.p && g.p <= g.high) metrics[k] = { p: g.p, low: g.low, high: g.high };
        else console.error(`skipped: ${s.principle}/${s.model} ${id} ${k}`);
      }
      if (Object.keys(metrics).length) rows.push({ ...base, id: `${batch}/${s.principle}@${s.rev}/${s.model}/${id}`, by: `${s.principle}@${s.rev}/${s.model}`, principle: `${s.principle}@${s.rev}`, model: s.model, roster: id, roleKey: roleKey(id), metrics, reason: String(a?.reason ?? "").slice(0, 400) });
    }
  }
  const weights = learnedWeights(m.backtest ? new Set(m.rosters) : new Set());
  for (const id of m.rosters) {
    const judges = rows.filter(r => r.roster === id && isJudge(r)), stats = statistical(id, m.epoch), past = m.backtest ? null : ownPast(id, m.epoch);
    const all: { by: string; metrics: Prediction["metrics"] }[] = [...judges.map(j => ({ by: authorOf(j), metrics: j.metrics })), { by: "similar-decks/stat", metrics: stats["similar-decks"] }, ...(past ? [{ by: "own-past/stat", metrics: past }] : [])];
    const pool = (w: (by: string) => number) => Object.fromEntries(metricsFor(roster(id).deck).flatMap(k => { const gs = all.filter(a => a.metrics[k]).map(a => ({ g: a.metrics[k]!, w: w(a.by) })); return gs.length ? [[k, combine(gs)]] : []; }));
    const add = (name: string, metrics: Prediction["metrics"]) => rows.push({ ...base, id: `${batch}/${name}/${id}`, by: name, principle: name, model: "stat", roster: id, roleKey: roleKey(id), metrics });
    add("base-rate", stats["base-rate"]); add("similar-decks", stats["similar-decks"]);
    if (past) add("own-past", past);
    if (judges.length) { add("ensemble-equal", pool(() => 1)); add("ensemble-learned", pool(by => weights.get(by) ?? weights.get("") ?? 1)); }
  }
  const fresh = rows.filter(r => !had.has(r.id));
  append(fresh); 
  // Keep the briefs and answers: they show exactly what each predictor knew.
  const keep = `${HOME}/predictions/${batch}`; mkdirSync(keep, { recursive: true });
  for (const f of readdirSync(`${WORK}/${batch}`)) writeFileSync(`${keep}/${f}`, readFileSync(`${WORK}/${batch}/${f}`));
  console.log(`${fresh.length} prediction(s) registered for ${m.rosters.length} roster(s), epoch ${m.epoch}${m.backtest ? " (backtest)" : ""}.\n`);
  if (m.backtest) console.log(ranking(rows, m.rosters)); else { argv.push("--epoch", m.epoch); refresh(); } // every roster, so that all chances in the ranking are comparable
}
/** Distance of the win shares from even, 0 = every team wins equally often. */
const skew = (x: Partial<Record<Metric, { p: number }>>) => { const s = (["centaur", "werewolf", "pyre"] as Metric[]).flatMap(k => (x[k] ? [x[k]!.p] : [])); return Math.max(...s) - Math.min(...s); };
/** Chance that a roster is balanced: every team's win share within the guards of docs/design/gym.md 2.1 (half to 1.6 times
 * an even share) and a flip rate of at least 0.4, each belief taken on its own. */
function balancedChance(x: Prediction["metrics"]): number {
  const teams = (["centaur", "werewolf", "pyre"] as Metric[]).filter(k => x[k]), mass = (g: Guess, lo: number, hi: number) => density(g).reduce((a, w, i, d) => { const t = (i + 0.5) / d.length; return a + (t >= lo && t <= hi ? w : 0); }, 0);
  return teams.reduce((a, k) => a * mass(x[k]!, 0.5 / teams.length, 1.6 / teams.length), x.flip ? mass(x.flip, 0.4, 1) : 1);
}
/** $GYM_HOME/predictions-rank.json: {roster: chance of balanced}, the newest learned ensemble of every roster (the scheduler's prior). */
function writeRank() {
  const newest = new Map<string, Prediction>();
  for (const p of predictions()) if ((p.by === "ensemble-learned" || p.by === "ensemble-corrected") && !p.backtest) newest.set(p.roster, p);
  writeFileSync(`${HOME}/predictions-rank.json`, JSON.stringify(Object.fromEntries([...newest].map(([id, p]) => [id, Number(balancedChance(p.metrics).toFixed(3))]).sort((a, b) => (b[1] as number) - (a[1] as number))), null, 1) + "\n");
}
function ranking(rows: Prediction[], ids: string[]): string {
  const best = ids.flatMap(id => rows.filter(r => r.roster === id && r.by.startsWith("ensemble-") && r.by !== "ensemble-equal").slice(-1)).sort((a, b) => balancedChance(b.metrics) - balancedChance(a.metrics));
  return ["| rank | roster | chance balanced | Centaur | Werewolf | Pyre | skew | flip | vote accuracy | sway | predictors disagree by |", "|---|---|---|---|---|---|---|---|---|---|---|", ...best.map((r, i) => {
    const js = rows.filter(x => x.roster === r.roster && isJudge(x)), g = (k: Metric) => (r.metrics[k] ? `${pct(r.metrics[k]!.p)} (${pct(r.metrics[k]!.low)}-${pct(r.metrics[k]!.high)})` : "-");
    const sd = mean((["centaur", "werewolf", "pyre"] as Metric[]).filter(k => r.metrics[k]).map(k => { const xs = js.flatMap(j => (j.metrics[k] ? [j.metrics[k]!.p] : [])), mu = mean(xs); return Math.sqrt(mean(xs.map(x => (x - mu) ** 2))); }));
    return `| ${i + 1} | ${r.roster} | ${pct(balancedChance(r.metrics))} | ${g("centaur")} | ${g("werewolf")} | ${g("pyre")} | ${pct(skew(r.metrics as never))} | ${pct(r.metrics.flip?.p ?? 0)} | ${pct(r.metrics.accuracy?.p ?? 0)} | ${r.metrics.sway ? pct(r.metrics.sway.p) : "-"} | ${pct(sd)} |`;
  })].join("\n");
}

// ───────────── score ─────────────
interface Scored { p: Prediction; o: Obs; epoch: string; skill: number; perMetric: Partial<Record<Metric, { skill: number; err: number; se: number; inside: boolean }>> }
/** Fewest games before a roster's result says anything about a prediction. */
const MIN_GAMES = 8;
function scoreAll(rows = predictions()): Scored[] {
  const ledger = readLedger(HOME).filter(g => g.valid) as (Row & { at: string; roleKey?: string })[], out: Scored[] = [];
  const cache = new Map<string, Obs>();
  for (const p of rows) for (const epoch of p.epoch ? [p.epoch] : [...new Set(ledger.map(g => g.epoch))]) {
    const key = `${p.roster}|${epoch}|${p.roleKey ?? ""}|${p.backtest ? "" : p.at}`;
    if (!cache.has(key)) cache.set(key, observe(ledger.filter(g => canon(g.roster) === canon(p.roster) && g.epoch === epoch && (g.roleKey ?? "") === (p.roleKey ?? "") && (p.backtest || g.at > p.at))));
    const o = cache.get(key)!; if (o.games < MIN_GAMES) continue;
    out.push(...scoreRow(p, o, epoch));
  }
  return out;
}
const refs = new Map<string, Partial<Record<Metric, Guess>>>();
function scoreRow(p: Prediction, o: Obs, epoch: string): Scored[] {
  const key = `${p.roster}|${epoch}`; if (!refs.has(key)) refs.set(key, statistical(p.roster, epoch)["base-rate"]);
  const ref = refs.get(key)!, perMetric: Scored["perMetric"] = {};
  for (const [k, g] of Object.entries(p.metrics) as [Metric, Guess][]) {
    const x = o.at[k]; if (!x || !ref[k]) continue;
    perMetric[k] = { skill: logScore(density(g), x) - logScore(density(ref[k]!), x), err: g.p - x.x, se: x.se, inside: intervalScore(g, x) };
  }
  // Sway has a column of its own but stays out of the average: few games measure it, and older forecasts lack it.
  const ks = Object.entries(perMetric).filter(([k]) => k !== "sway"); return ks.length ? [{ p, o, epoch, skill: mean(ks.map(([, c]) => c.skill)), perMetric }] : [];
}
/** Weights for the ensemble: exp(half the summed skill), so an author gains influence only with evidence. */
const learnedWeights = (exclude: Set<string>) => weightsFrom(scoreAll().filter(s => isJudge(s.p) || s.p.by === "similar-decks" || s.p.by === "own-past"), exclude);
function weightsFrom(rows: Scored[], exclude: Set<string>): Map<string, number> {
  const by = new Map<string, number>();
  for (const s of rows) if (!exclude.has(s.p.roster)) by.set(authorOf(s.p), (by.get(authorOf(s.p)) ?? 0) + 0.5 * s.skill);
  const top = Math.max(0, ...by.values()), w = new Map([...by].map(([k, v]) => [k, Math.max(0.02, Math.exp(v - top))]));
  // An author never scored gets the average weight.
  w.set("", w.size ? mean([...w.values()]) : 1);
  return w;
}
/** What an author's own record says its number really means: a line fitted to its past predictions (never the target's),
 * starting from "take it at face value". Games of another epoch count, with extra doubt. */
function corrector(past: Scored[], epoch: string, excludeRoster: string): (author: string, k: Metric, g: Guess) => Guess {
  const memo = new Map<string, ReturnType<typeof calibrate>>();
  return (author, k, g) => {
    const key = `${author}|${k}`;
    if (!memo.has(key)) memo.set(key, calibrate(past.filter(s => authorOf(s.p) === author && s.p.roster !== excludeRoster && s.perMetric[k]).map(s => ({ said: s.p.metrics[k]!.p, was: s.o.at[k]!.x, se: Math.hypot(s.o.at[k]!.se, s.epoch === epoch ? 0 : 0.25) }))));
    const c = memo.get(key)!, p = clamp(c.at(g.p)), sd = Math.max((g.high - g.low) / 2.56, c.sd);
    return { p, low: clamp(p - 1.28 * sd), high: clamp(p + 1.28 * sd) };
  };
}
const usable = (s: Scored) => isJudge(s.p) || ["similar-decks", "base-rate", "own-past"].includes(s.p.by);
/** Every scored author prediction as it would have read after correction from the OTHER rosters only. */
function correctedScores(all: Scored[]): Scored[] {
  const mine = all.filter(usable), fix = new Map<string, ReturnType<typeof corrector>>(), out: Scored[] = [];
  for (const s of mine) {
    const key = `${s.epoch}|${s.p.roster}`; if (!fix.has(key)) fix.set(key, corrector(mine, s.epoch, s.p.roster));
    const metrics = Object.fromEntries((Object.keys(s.perMetric) as Metric[]).map(k => [k, s.p.by === "base-rate" ? s.p.metrics[k]! : fix.get(key)!(authorOf(s.p), k, s.p.metrics[k]!)])) as Prediction["metrics"];
    out.push(...scoreRow({ ...s.p, metrics }, s.o, s.epoch));
  }
  return out;
}
/** The corrected ensemble for one roster: authors corrected, then weighted by how well their corrected record predicts. */
function correctedEnsemble(id: string, epoch: string, authors: { by: string; metrics: Prediction["metrics"] }[], all: Scored[], done: Scored[]): Prediction["metrics"] {
  const fix = corrector(all.filter(usable), epoch, id), w = weightsFrom(done, new Set([id]));
  return Object.fromEntries(metricsFor(roster(id).deck).flatMap(k => {
    const gs = authors.filter(a => a.metrics[k]).map(a => ({ g: a.by === "base-rate/stat" ? a.metrics[k]! : fix(a.by, k, a.metrics[k]!), w: w.get(a.by) ?? w.get("") ?? 1 }));
    return gs.length ? [[k, combine(gs)]] : [];
  }));
}
/** Recombines registered predictions with everything learned since, as new dated rows, and rewrites the ranking. */
function refresh() {
  const rows = predictions(), all = scoreAll(rows), done = correctedScores(all), at = new Date().toISOString(), epoch = epochNow(), out: Prediction[] = [];
  const live = rows.filter(p => p.epoch === epoch && !p.backtest), only = flag("rosters")?.split(",");
  for (const id of [...new Set(live.map(p => p.roster))].filter(x => !only || only.includes(x))) {
    // The newest answer of each author. Statistical members are recomputed; both leave this roster's own games out.
    const newest = new Map<string, Prediction>(); for (const p of live) if (p.roster === id && isJudge(p) && (p.roleKey ?? "") === roleKey(id)) newest.set(authorOf(p), p);
    const stats = statistical(id, epoch), past = ownPast(id, epoch), authors = [...[...newest].map(([by, p]) => ({ by, metrics: p.metrics })), { by: "similar-decks/stat", metrics: stats["similar-decks"] }, { by: "base-rate/stat", metrics: stats["base-rate"] }, ...(past ? [{ by: "own-past/stat", metrics: past }] : [])];
    out.push({ v: 1, id: `refresh-${at}/ensemble-corrected/${id}`, at, session: SESSION, batch: `refresh-${at}`, by: "ensemble-corrected", principle: "ensemble-corrected", model: "stat", roster: id, epoch, roleKey: roleKey(id), metrics: correctedEnsemble(id, epoch, authors, all, done) });
  }
  append(out); writeRank();
  console.log(`${out.length} roster(s) recombined.\n`); console.log(ranking([...live.filter(isJudge), ...out], out.map(p => p.roster)));
}
function spearman(a: number[], b: number[]): number | null {
  if (a.length < 4) return null;
  const rank = (x: number[]) => x.map(v => x.filter(u => u < v).length + (x.filter(u => u === v).length - 1) / 2), ra = rank(a), rb = rank(b), ma = mean(ra), mb = mean(rb);
  const c = ra.reduce((s, r, i) => s + (r - ma) * (rb[i] - mb), 0), v = Math.sqrt(ra.reduce((s, r) => s + (r - ma) ** 2, 0) * rb.reduce((s, r) => s + (r - mb) ** 2, 0));
  return v ? c / v : null;
}
/** One roster under one version of the rules. */
const cellOf = (r: Scored) => `${r.epoch}/${r.p.roster}/${r.p.roleKey ?? ""}`;
interface Line { who: string; rosters: number; skill: number; lo: number; hi: number; rmse: number; inside: number; order: number | null; perMetric: Partial<Record<Metric, number>> }
function board(rows: Scored[], who: (p: Prediction) => string): Line[] {
  const rand = rng("board");
  return [...new Set(rows.map(r => who(r.p)))].map(name => {
    const mine = rows.filter(r => who(r.p) === name), ids = [...new Set(mine.map(r => cellOf(r)))];
    const perRoster = ids.map(id => mean(mine.filter(r => cellOf(r) === id).map(r => r.skill)));
    const boots = Array.from({ length: 1000 }, () => mean(perRoster.map(() => perRoster[Math.floor(rand() * perRoster.length)]))).sort((a, b) => a - b);
    const cells = mine.flatMap(r => Object.values(r.perMetric)), shares = mine.flatMap(r => (["centaur", "werewolf", "pyre"] as Metric[]).flatMap(k => (r.perMetric[k] ? [r.perMetric[k]!] : [])));
    // Error with the sampling noise of the observed share taken out.
    const mse = mean(shares.map(c => c.err ** 2 - c.se ** 2));
    const pair = ids.map(id => { const rs = mine.filter(r => cellOf(r) === id), o = rs[0].o; return [mean(rs.map(r => skew(r.p.metrics as never))), skew(Object.fromEntries((["centaur", "werewolf", "pyre"] as Metric[]).flatMap(k => (o.at[k] && rs[0].p.metrics[k] ? [[k, { p: o.at[k]!.x }]] : []))) as never)]; });
    const perMetric = Object.fromEntries(METRICS.flatMap(k => { const xs = mine.flatMap(r => (r.perMetric[k] ? [r.perMetric[k]!.skill] : [])); return xs.length ? [[k, mean(xs)]] : []; }));
    return { who: name, rosters: ids.length, skill: mean(perRoster), lo: boots[25], hi: boots[974], rmse: Math.sqrt(Math.max(0, mse)), inside: mean(cells.map(c => (c.inside ? 1 : 0))), order: spearman(pair.map(x => x[0]), pair.map(x => x[1])), perMetric };
  }).sort((a, b) => b.skill - a.skill);
}
function table(lines: Line[]): string {
  const s = (x: number | undefined) => (x === undefined ? "-" : `${x >= 0 ? "+" : ""}${x.toFixed(2)}`);
  return ["| predictor | rosters | skill | 95% range | win-share error | inside its 80% range | orders rosters by balance | " + METRICS.join(" | ") + " |", `|---|---|---|---|---|---|---|${METRICS.map(() => "---|").join("")}`,
    ...lines.map(l => `| ${l.who} | ${l.rosters} | ${s(l.skill)} | ${s(l.lo)} to ${s(l.hi)} | ${(100 * l.rmse).toFixed(0)} pts | ${pct(l.inside)} | ${l.order === null ? "-" : s(l.order)} | ${METRICS.map(k => s(l.perMetric[k])).join(" | ")} |`)].join("\n");
}
/** Same size and settings, and all but one card in common. */
function oneCardApart(a: string, b: string): boolean {
  const x = roster(a), y = roster(b); if (x.deck.length !== y.deck.length || x.center !== y.center) return false;
  const left = [...y.deck]; for (const c of x.deck) { const i = left.indexOf(c); if (i >= 0) left.splice(i, 1); }
  return left.length === 1 && canonicalRules(x) === canonicalRules(y);
}
const canonicalRules = (r: Roster) => JSON.stringify(Object.entries(r.rules).sort());
/** One card's difference, either the same deck before and after a card changed or two decks one card apart: did an author
 * foresee which way each win share would move? */
function changes(all: Scored[]): string[] {
  const by = new Map<string, { said: number; was: number }[]>(), pairs = new Set<string>(), near = new Map<string, boolean>();
  const live = [...new Map(all.filter(r => !r.p.backtest).map(r => [`${authorOf(r.p)}|${cellOf(r)}`, r])).values()]; // each author's newest word on a deck
  for (const [i, a] of live.entries()) for (const b of live.slice(i + 1)) {
    if (a.epoch !== b.epoch || authorOf(a.p) !== authorOf(b.p)) continue;
    const pair = [cellOf(a), cellOf(b)].sort().join(" ");
    if (!near.has(pair)) near.set(pair, a.p.roster === b.p.roster || oneCardApart(a.p.roster, b.p.roster));
    if (!near.get(pair)) continue;
    pairs.add(pair);
    for (const k of ["centaur", "werewolf", "pyre", "flip"] as Metric[]) if (a.perMetric[k] && b.perMetric[k]) by.set(a.p.principle, [...(by.get(a.p.principle) ?? []), { said: a.p.metrics[k]!.p - b.p.metrics[k]!.p, was: a.o.at[k]!.x - b.o.at[k]!.x }]);
  }
  if (!by.size) return [];
  const cos = (xs: { said: number; was: number }[]) => { const v = Math.sqrt(xs.reduce((s, x) => s + x.said ** 2, 0) * xs.reduce((s, x) => s + x.was ** 2, 0)); return v ? xs.reduce((s, x) => s + x.said * x.was, 0) / v : 0; };
  return [`## Foreseeing one card (${pairs.size} pairs)`, "", "A pair is one deck before and after a card changed, or two decks one card apart. Agreement: how well the forecast moves in win shares and flip rate line up with the real ones (+1 = same pattern, 0 = unrelated, -1 = opposite). Right way: share of moves with the right sign, no-moves left out (guessing gives 50%). Moves within a pair, and pairs that share a deck, are not independent.", "", "| predictor | moves | agreement | right way |", "|---|---|---|---|",
    ...[...by].map(([who, xs]) => ({ who, xs, c: cos(xs) })).sort((a, b) => b.c - a.c).map(l => `| ${l.who} | ${l.xs.length} | ${l.c >= 0 ? "+" : ""}${l.c.toFixed(2)} | ${pct(mean(l.xs.filter(x => x.said * x.was).map(x => (x.said * x.was > 0 ? 1 : 0))))} |`), ""];
}
function score() {
  const all = scoreAll(), out = [`# Predictor scoreboard (${new Date().toISOString().slice(0, 16)}Z)`, "",
    "Skill: how much more probable the predictor made the observed result than the base rate did (mean log score per measure except sway, in nats; 0 = no better than always predicting the average roster). The range resamples rosters. Win-share error has the sampling noise of the results taken out. Orders rosters: rank correlation of predicted and observed skew, +1 = perfect order. A roster counts once it has " + MIN_GAMES + " valid games after the prediction.", ""];
  for (const [title, rows] of [["Registered before the games", all.filter(r => !r.p.backtest)], ["Backtest: blind predictors, games already played", all.filter(r => r.p.backtest)]] as const) {
    if (!rows.length) { out.push(`## ${title}`, "", "Nothing to score yet.", ""); continue; }
    for (const epoch of [...new Set(rows.map(r => r.epoch))].sort()) {
      const mine = rows.filter(r => r.epoch === epoch);
      out.push(`## ${title}, epoch ${epoch}`, "", "By principle (models averaged):", "", table(board(mine, p => p.principle)), "");
      if (mine.some(r => isJudge(r.p))) out.push("By model:", "", table(board(mine.filter(r => isJudge(r.p)), p => p.model)), "");
      const ids = [...new Set(mine.map(cellOf))];
      out.push("Observed against the ensemble:", "", "| roster | games | " + METRICS.join(" | ") + " |", `|---|---|${METRICS.map(() => "---|").join("")}`, ...ids.map(id => {
        const here = mine.filter(r => cellOf(r) === id), { o, p } = here[0], e = (here.find(r => r.p.by === "ensemble-corrected") ?? here.find(r => r.p.by === "ensemble-learned"))?.p, deck = roster(p.roster).deck;
        return `| ${p.roster}${p.roleKey ? ` (${p.roleKey})` : ""} | ${o.games} | ${METRICS.map(k => (o.at[k] && (k !== "pyre" || hasPyre(deck)) ? `${pct(o.at[k]!.x)}${e?.metrics[k] ? ` (said ${pct(e.metrics[k]!.p)})` : ""}` : "-")).join(" | ")} |`;
      }), "");
    }
  }
  out.push(...changes(all));
  const done = correctedScores(all);
  for (const epoch of [...new Set(done.map(r => r.epoch))].sort()) out.push(`## After correction, epoch ${epoch}`, "", "Each predictor again, its numbers first corrected by its own errors on the OTHER rosters (leave one out). This shows whether a principle tells decks apart once its general lean is removed.", "", table(board(done.filter(r => r.epoch === epoch), p => p.principle)), "");
  const w = weightsFrom(done, new Set()); if (w.size > 1) out.push("## Weights the corrected ensemble will use next", "", [...w].filter(([k]) => k).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", "), "");
  const text = out.join("\n");
  writeFileSync(flag("out") ?? `${HOME}/predictions.md`, text);
  if (flag("json")) writeFileSync(flag("json")!, JSON.stringify(all.map(s => ({ by: s.p.by, principle: s.p.principle, model: s.p.model, roster: s.p.roster, epoch: s.epoch, backtest: !!s.p.backtest, games: s.o.games, skill: s.skill, perMetric: s.perMetric })), null, 1));
  console.log(text);
}

/** The ranges of roster-candidates.json: only the win shares, which are measured the same way here. */
function importCandidates() {
  const doc = readJson<{ candidates: { id: string; source?: string; predictions?: { id: string; metric: string; low: number | null; high: number | null; confidence: number }[] }[] }>(`${REPO}/docs/research/roster-candidates.json`), had = new Set(predictions().map(p => p.id)), rows: Prediction[] = [];
  for (const c of doc.candidates) {
    const metrics: Prediction["metrics"] = {};
    for (const p of c.predictions ?? []) { const k = p.metric.match(/^winShare\.(centaur|werewolf|pyre)$/)?.[1] as Metric | undefined; if (k && p.low !== null && p.high !== null) metrics[k] = { p: (p.low + p.high) / 2, low: p.low, high: p.high, confidence: p.confidence }; }
    const at = /added 10 Dec/.test(c.source ?? "") ? "2026-12-10T22:06:21.000Z" : "2026-12-09T11:45:28.000Z";
    if (Object.keys(metrics).length) rows.push({ v: 1, id: `candidates/${c.id}`, at, session: SESSION, batch: "roster-candidates", by: "designer-9dec", principle: "designer-9dec", model: "designer", roster: c.id, epoch: null, metrics });
  }
  const fresh = rows.filter(r => !had.has(r.id)); append(fresh); console.log(`${fresh.length} roster(s) imported.`);
}

({ brief, register, refresh, score, "import-candidates": importCandidates } as Record<string, () => void>)[argv[0]]?.() ?? (argv[0] ? undefined : console.log("commands: brief, register, refresh, score, import-candidates (docs/gym/PREDICT.md)"));
