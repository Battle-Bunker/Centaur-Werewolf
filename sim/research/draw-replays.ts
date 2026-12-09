/**
 * Draw replays: turns ONE finished game (a natural draw whose seats chose their own night) into a spec that replays
 * the same draw (same deal, same night seed, same night plans) R more times, so that only the day differs.
 *
 *   npx tsx sim/research/draw-replays.ts <outDir>/<label dir> [--replays 4] [--from 2] [--timers dusk,day,vote] > spec.json
 *   npx tsx sim/research/draw-replays.ts check <outDir>      (groups games by draw, flags fingerprint mismatches, counts winners)
 *
 * The first game of a draw is a spec entry with `scenario: { dealSeed, seed }` and no cards or plans, labelled
 * `<roster>~d<k>#1`; its replays get labels `<roster>~d<k>#2..`. The plans are each seat's own answers to its plan
 * turns (a copier's second plan turn included), fed back by the runner without a model call.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { ROLES } from "../../shared/roles";

const argv = process.argv.slice(2);
const flag = (name: string, dflt?: string) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : dflt; };
const idOf = (name: string) => { const r = ROLES.find(x => x.name === name); if (!r) throw new Error(`unknown role name ${name}`); return r.id; };
const read = (f: string) => JSON.parse(readFileSync(f, "utf8"));

export function winnerOf(g: { winningTeam?: string | null; pyreWon?: boolean | null }) {
  const main = g.winningTeam === "centaur" || g.winningTeam === "werewolf" ? g.winningTeam : "";
  return [main, g.pyreWon ? "pyre" : ""].filter(Boolean).join("+") || "void";
}

if (argv[0] === "check") {
  const out = resolve(argv[1]);
  const draws = new Map<string, { label: string; fp: string | null; win: string; errors: number; random: number }[]>();
  for (const d of readdirSync(out)) {
    const f = join(out, d, "game.json");
    if (!existsSync(f)) continue;
    const g = read(f);
    const draw = String(g.label).replace(/#\d+$/, "");
    (draws.get(draw) ?? draws.set(draw, []).get(draw)!).push({ label: g.label, fp: g.fingerprint, win: winnerOf(g), errors: (g.errors ?? []).length, random: (g.seatsResult ?? []).filter((s: { randomVote?: boolean }) => s.randomVote).length });
  }
  for (const [draw, gs] of [...draws].sort()) {
    const fps = new Set(gs.map(g => g.fp));
    const tally: Record<string, number> = {};
    for (const g of gs) tally[g.win] = (tally[g.win] ?? 0) + 1;
    console.log(`${draw}\tn=${gs.length}\t${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(", ")}\t${fps.size > 1 ? `FINGERPRINT MISMATCH (${[...fps].join(" ")})` : `fp ${[...fps][0]}`}\terrors ${gs.reduce((x, g) => x + g.errors, 0)}, random votes ${gs.reduce((x, g) => x + g.random, 0)}`);
  }
} else {
  const dir = resolve(argv[0]);
  const g = read(join(dir, "game.json")), result = read(join(dir, "result.json")).result, answers = read(join(dir, "answers.json")) as { seat: number; kind: string; text: string; error?: string }[];
  const cards = [...result.scenario.dealt, ...result.scenario.dealtCentre].map(idOf);
  const plans: Record<string, unknown[]> = {};
  for (const a of answers.filter(a => a.kind === "plan")) {
    let rules: unknown[] = [];
    try { rules = JSON.parse(a.text.slice(a.text.indexOf("{"), a.text.lastIndexOf("}") + 1)).rules ?? []; } catch { /* an unanswered plan: the server forced random moves; the night seed replays them */ }
    plans[String(a.seat)] = [...(plans[String(a.seat)] ?? []), ...rules];
  }
  for (let s = 0; s < g.seats; s++) plans[String(s)] ??= [];
  const base = String(g.label).replace(/#\d+$/, "");
  const from = Number(flag("from", "2")), n = Number(flag("replays", "4"));
  const t = flag("timers")?.split(",").map(Number);
  const games = Array.from({ length: n }, (_, i) => ({
    label: `${base}#${from + i}`, note: `replay of ${g.label} (fingerprint ${g.fingerprint})`, deck: g.deck, center: g.center, rules: g.rules,
    ...(t ? { timers: { dusk: t[0], day: t[1], vote: t[2] } } : {}),
    scenario: { cards, dealSeed: result.scenario.dealSeed, seed: result.scenario.nightSeed, plans },
  }));
  console.log(JSON.stringify({ expectFingerprint: g.fingerprint, games }, null, 1));
}
