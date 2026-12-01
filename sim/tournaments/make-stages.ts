/**
 * Writes the play-test decks of docs/design/synthesis.md section 5 as tournament files, one per stage:
 *   stage1-controls.json   C1 (5/3 and 5/6) and C2 (7/4), each in three rule arms: legacy, +Blood Price, +Blood Price and Census
 *   stage2-mechanics.json  T1 to T6, one mechanic per deck, default rules
 *   stage3-combos.json     X1 (5/3) and X2 (7/6), default rules
 *   stage4-owner.json      the owner's families (docs/design/owner-directions.md), each isolated against a control
 *                          deck of the same size, then combined: twins, stealers, distortion, forgery, the Hush
 * Every arm of a deck gets the same deal seeds (seed 1000*deck + n), so arms differ only in their rules. A table with a
 * seed is a play-test table (its host sees the deal). Run:  npx tsx sim/tournaments/make-stages.ts [tables per arm = 4]
 * For the strong/weak pairings of the test plan, add "agents": { "byTeam": { ... } } to a file or table (see arena.ts).
 */
import { writeFileSync } from "node:fs";
import { deckProblem } from "../../shared/engine";
import { legacyRecommendedDeck, ROLE } from "../../shared/roles";
import { LEGACY_RULES } from "../../shared/settings";

const PER_ARM = Number(process.argv[2] ?? 4);
const FIVE = ["Alder", "Bryn", "Cass", "Dov", "Esme"], SIX = [...FIVE, "Fen"], SEVEN = [...SIX, "Greer"], EIGHT = [...SEVEN, "Hale"];
const timers = { dusk: 120, turn: 12, day: 420, vote: 20 };
interface Arm { label: string; deck: string[]; center: number; players: string[]; rules?: Record<string, unknown> }
const ARMS_RULES: [string, Record<string, unknown>][] = [["legacy", { ...LEGACY_RULES }], ["bp", { ...LEGACY_RULES, bloodPrice: true }], ["bp-census", {}]];

/**
 * The evidence amendment (docs/design/owner-directions.md section 12): a proclamation needs a Forger in the deck and a
 * seal needs a seal forger. Decks written before it keep their shape: a lone Herald gives way to a Farrier (or, beside a
 * Pale Herald, to the Forger the pair needs), a lone Notary to a Herder and a lone Signet to a Sentry.
 */
function amend(deck: string[], rules: Record<string, unknown>): string[] {
  let d = [...deck];
  const proclaims = d.some(id => id === "herald" || ROLE[id]?.twinOf === "herald");
  if (proclaims && (!d.includes("forger") || rules.dawnProclamations === false)) d = d.map(id => (id === "herald" ? (d.includes("paleherald") && rules.dawnProclamations !== false ? "forger" : "farrier") : id));
  if (!d.some(id => ROLE[id]?.chat === "forge")) d = d.map(id => (id === "notary" ? "herder" : id === "signet" ? "sentry" : id));
  return d;
}
function tables(arms: Arm[], deckNo: (a: Arm) => number) {
  return arms.flatMap(a => {
    const deck = amend(a.deck, a.rules ?? {});
    const problem = deckProblem(deck, a.players.length, a.center, a.rules ?? {});
    if (problem) throw new Error(`${a.label}: ${problem}`);
    return Array.from({ length: PER_ARM }, (_, n) => ({ ...a, deck, label: `${a.label}#${n + 1}`, seed: 1000 * deckNo(a) + n + 1, ...(a.rules && Object.keys(a.rules).length ? {} : { rules: undefined }) }));
  });
}
const write = (name: string, about: string, ts: unknown[]) => writeFileSync(new URL(`./${name}.json`, import.meta.url), JSON.stringify({ about, timers, tables: ts }, null, 1) + "\n");

// ── stage 1: controls ──
const c1 = ["werewolf", "werewolf", "sage", "centaur", "centaur", "herald", "rustler", "sentry"];
const controls: [string, string[], number, string[]][] = [
  ["C1-control5x3", c1, 3, FIVE],
  ["C1-control5x6", [...c1, "centaur", "farrier", "herder"], 6, FIVE],
  ["C2-control7x4", legacyRecommendedDeck(7, 4), 4, SEVEN],
];
const stage1: Arm[] = controls.flatMap(([label, deck, center, players]) => ARMS_RULES.map(([arm, rules]) => ({ label: `${label}-${arm}`, deck, center, players, rules })));
write("stage1-controls", "Control decks in three rule arms (legacy; +Blood Price; +Blood Price and Census, i.e. the defaults). Same deal seeds across arms.", tables(stage1, a => controls.findIndex(c => a.label.startsWith(c[0])) + 1));

// ── stage 2: one mechanic per deck ──
const stage2: Arm[] = [
  { label: "T1-horse5x3", center: 3, players: FIVE, deck: ["werewolf", "stalkinghorse", "sage", "centaur", "centaur", "rustler", "sentry", "herder"] },
  { label: "T2-glamour5x4", center: 4, players: FIVE, deck: ["glamour", "werewolf", "sage", "centaur", "centaur", "herald", "rustler", "farrier", "sentry"] },
  { label: "T3-eavesdropper7x4", center: 4, players: SEVEN, deck: ["werewolf", "eavesdropper", "tracker", "sage", "centaur", "centaur", "herald", "rustler", "farrier", "herder", "sentry"] },
  { label: "T4-biter7x3", center: 3, players: SEVEN, deck: ["werewolf", "biter", "sage", "herald", "centaur", "centaur", "rustler", "farrier", "herder", "sentry"] },
  { label: "T5-thief-forger5x5", center: 5, players: FIVE, deck: ["werewolf", "moonthief", "forger", "herald", "sage", "centaur", "centaur", "rustler", "farrier", "sentry"], rules: { daySwap: true, thiefMinPlayers: 5 } },
  { label: "T6-loners5x4", center: 4, players: FIVE, deck: ["werewolf", "werewolf", "sage", "centaur", "rustler", "sentry", "herald", "cuckoo", "oxpecker"] },
];
write("stage2-mechanics", "One defector mechanic (or the Wildwood) per deck, default rules. T5 turns the Moon-Thief's day swap on and lowers its table size to 5.", tables(stage2, a => 10 + stage2.indexOf(a)));

// ── stage 3: combinations ──
const stage3: Arm[] = [
  { label: "X1-combo5x3", center: 3, players: FIVE, deck: ["werewolf", "glamour", "stalkinghorse", "sage", "centaur", "herald", "sentry", "cuckoo"] },
  { label: "X2-combo7x6", center: 6, players: SEVEN, deck: ["werewolf", "eavesdropper", "biter", "stalkinghorse", "sage", "herald", "centaur", "centaur", "farrier", "sentry", "phoenix", "cuckoo", "oxpecker"] },
];
write("stage3-combos", "Combinations: X1 at 5/3 and the full ecosystem X2 at 7/6, default rules.", tables(stage3, a => 20 + stage3.indexOf(a)));
// ── stage 4: the owner's families, each against the same control (7 players, 4 centre) ──
const control7 = ["werewolf", "werewolf", "sage", "notary", "centaur", "centaur", "herald", "rustler", "farrier", "herder", "sentry"];
const stage4: Arm[] = [
  { label: "O0-control7x4", center: 4, players: SEVEN, deck: control7 },
  { label: "O1-twins7x4", center: 4, players: SEVEN, deck: ["werewolf", "moonsage", "sage", "notary", "centaur", "duncentaur", "paleherald", "herald", "rustler", "herder", "sentry"] },
  { label: "O2-stealers7x4", center: 4, players: SEVEN, deck: ["werewolf", "werewolf", "sage", "notary", "cutpurse", "cutpurse", "pickpocket", "drifter", "poacher", "latecomer", "sentry"] },
  { label: "O3-distortion7x4", center: 4, players: SEVEN, deck: ["werewolf", "glamour", "wisp", "mistweaver", "sage", "notary", "centaur", "centaur", "herald", "herder", "sentry"] },
  { label: "O4-forgery7x4", center: 4, players: SEVEN, deck: ["werewolf", "werewolf", "counterfeiter", "forger", "sage", "notary", "signet", "centaur", "herald", "herder", "sentry"] },
  { label: "O5-hush7x4", center: 4, players: SEVEN, deck: ["werewolf", "werewolf", "hush", "sage", "notary", "centaur", "centaur", "herald", "rustler", "herder", "sentry"] },
  { label: "O6-combined7x5", center: 5, players: SEVEN, deck: ["werewolf", "duncentaur", "moonsage", "sage", "notary", "cutpurse", "pickpocket", "poacher", "mistweaver", "counterfeiter", "hush", "herald"] },
  { label: "O7-control-mandatory7x4", center: 4, players: SEVEN, rules: { mandatorySteps: true }, deck: control7 },
];
write("stage4-owner", "The owner's families, each isolated against a 7/4 control deck, then combined; O7 is the control under the mandatory-night-steps rule. Default rules unless stated.", tables(stage4, a => 30 + stage4.indexOf(a)));
// ── stage 5: the Pyre and the copiers ──
const control5 = ["werewolf", "werewolf", "sage", "notary", "centaur", "herald", "rustler", "sentry"];
const withPhoenix = (kind: string): Arm => ({ label: `P2-${kind}5x4`, center: 4, players: FIVE, deck: ["werewolf", "werewolf", "phoenix", kind, "sage", "notary", "centaur", "herald", "sentry"] });
const stage5: Arm[] = [
  { label: "P0-control5x3", center: 3, players: FIVE, deck: control5 },
  { label: "P1-pyre5x4", center: 4, players: FIVE, deck: ["werewolf", "werewolf", "phoenix", "kindler", "sage", "notary", "centaur", "herald", "sentry"] },
  ...["lure", "falsewitness", "embercarrier", "heavyhand", "heir"].map(withPhoenix),
  { label: "P3-threeteams5x4", center: 4, players: FIVE, deck: ["werewolf", "glamour", "phoenix", "lure", "embercarrier", "sage", "notary", "centaur", "rustler"] },
  { label: "P3-threeteams6x4", center: 4, players: SIX, deck: ["werewolf", "werewolf", "phoenix", "lure", "heir", "sage", "notary", "centaur", "cutpurse", "herald"] },
  { label: "P3-threeteams7x5", center: 5, players: SEVEN, deck: ["werewolf", "werewolf", "moonsage", "phoenix", "lure", "embercarrier", "falsewitness", "sage", "notary", "centaur", "cutpurse", "herald"] },
  { label: "P3-threeteams8x5", center: 5, players: EIGHT, deck: ["werewolf", "werewolf", "hush", "moonsage", "phoenix", "lure", "embercarrier", "heavyhand", "sage", "notary", "centaur", "cutpurse", "herald"] },
  { label: "P4-copiers5x4", center: 4, players: FIVE, deck: ["werewolf", "werewolf", "gleaner", "echo", "sage", "notary", "centaur", "herald", "sentry"] },
  { label: "P4-copiers7x4", center: 4, players: SEVEN, deck: ["werewolf", "werewolf", "gleaner", "echo", "sage", "notary", "centaur", "centaur", "herald", "rustler", "sentry"] },
];
write("stage5-pyre-copiers", "The Pyre against a control, each Kindler kind alone with a Phoenix, three-team decks at 5, 6, 7 and 8 players, and the two copiers isolated. Default rules.", tables(stage5, a => 40 + stage5.indexOf(a)));
console.log("wrote stage1-controls.json, stage2-mechanics.json, stage3-combos.json, stage4-owner.json, stage5-pyre-copiers.json");
