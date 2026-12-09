// Builds sim/ai/confirm2.json: the 22 Nov confirmation scenarios (sim/tournaments/confirm/*.json) as ai-runner games,
// one entry per replay so each game can run as its own process. Same deck, seat order, centre, seed, night plans and
// rule options; plans are keyed by seat index instead of player name. Timers are generous for file-brain seats.
import { readFileSync, writeFileSync } from "node:fs";
const load = f => JSON.parse(readFileSync(`sim/tournaments/confirm/${f}.json`, "utf8")).tables;
const all = Object.fromEntries(["c5", "c5b", "c6", "c7", "c7k"].flatMap(load).map(t => [t.label, t]));
for (const t of load("cx")) all[t.label] = t; // the spares arms with the Lure retargeted (13:58 addendum)
const tiers = {
  core: ["F6-Q3-two-wolves-lure~off", "F6-Q3-two-wolves-lure~open", "F6-Q3-two-wolves-lure~cond", "F5-Q3-pyre-burn~off", "F5-Q3-pyre-burn~open",
    "PY6-S1-fakesage~off", "PY6-S1-fakesage~open", "PY6-S2-twowolfreads~off", "PY6-S2-twowolfreads~open",
    "F-K7-duel~off", "F-K7-duel~open", "F-P7-ember~off", "F-P7-ember~open"],
  back: ["F8-Q3-dressed-phoenix~off", "F8-Q3-dressed-phoenix~open", "F8-Q3-dressed-phoenix~spares", "PY6-S2-twowolfreads~spares", "F-P7-ember~spares"],
};
const games = [];
for (const [tier, labels] of Object.entries(tiers)) for (const label of labels) {
  const t = all[label];
  const plans = Object.fromEntries(Object.entries(t.scenario.plans ?? {}).map(([name, p]) => [String(t.players.indexOf(name)), p]));
  if (Object.keys(plans).includes("-1")) throw new Error(`${label}: plan for an unknown player`);
  for (let k = 1; k <= 10; k++) games.push({ label: `${label}#${k}`, tier: undefined, note: `${tier}; confirm-2 replay ${k}`, deck: t.deck, center: t.center, rules: t.rules ?? {}, scenario: { cards: t.scenario.cards, seed: t.scenario.seed, plans } });
}
writeFileSync("sim/ai/confirm2.json", JSON.stringify({ defaults: { timers: { dusk: 150, day: 600, vote: 120 } }, games }, null, 1));
console.log(games.length, "games written");
