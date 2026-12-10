/**
 * Measures the server's deal: opens and starts tables through the app's own commands (no agents), reads each seat's
 * dealt card from that player's own view, and compares where cards land with a uniform shuffle.
 *   npx tsx sim/deal-check.ts [tables = 200] [outFile] [--mcp]
 * Half the tables list the deck with the wolves first (as tables.ts does), half with the wolves last, so a bias that
 * follows deck position shows up as a difference between the halves. Also records the seating (join order → seat)
 * and whether whole deals repeat (a fixed seed would repeat them).
 * The rooms are left to finish by themselves (the shortest timers a normal table allows, forced random play).
 */
import { writeFileSync } from "node:fs";
import { deckProblem } from "../shared/engine";
import { connectSeat, run, token, tool, view } from "./lib";

const args = process.argv.slice(2).filter(a => !a.startsWith("--")); // flags may come anywhere
const N = Number(args[0] ?? 200), outFile = args[1], VIA_MCP = process.argv.includes("--mcp"); // --mcp: start through the MCP game_start tool, as agents do
// Round1 deck A with its Herald swapped for a plain Centaur: since the evidence amendment a Herald needs a Forger, and
// this check is about where cards land, not what they do. Change the deck freely, but keep two Werewolves (the summary
// below reports wolf placement) and keep it legal: the guard refuses a deck the server would refuse.
const DECK = ["werewolf", "werewolf", "sage", "centaur", "centaur", "centaur", "herder", "sentry"];
const PLAYERS = 5, CENTER = DECK.length - PLAYERS, NAMES = Array.from({ length: PLAYERS }, (_, i) => `P${i}`);
const problem = deckProblem(DECK as never, PLAYERS, CENTER);
if (problem) { console.error(`deal-check: DECK is not a legal deck: ${problem}`); process.exit(1); }
const rows: { order: string; deckOrder: string[]; dealt: string[]; center: string[]; seating: number[] }[] = [];

for (let n = 0; n < N; n++) {
  const order = n % 2 ? "wolves-last" : "wolves-first";
  const deckOrder = order === "wolves-first" ? DECK : [...DECK.slice(2), "werewolf", "werewolf"];
  const toks = NAMES.map(() => token());
  const { code } = (await run("room.create", toks[0], undefined, { name: NAMES[0] })) as { code: string };
  for (let i = 1; i < PLAYERS; i++) await run("room.join", toks[i], undefined, { code, name: NAMES[i] });
  await run("setup.setCenter", toks[0], code, { count: CENTER });
  for (const role of (await view(code, toks[0]))!.settings.deck) await run("setup.removeRole", toks[0], code, { role });
  for (const role of deckOrder) await run("setup.addRole", toks[0], code, { role });
  for (const [timer, seconds] of Object.entries({ dusk: 10, day: 30, vote: 5 })) await run("setup.setTimer", toks[0], code, { timer, seconds });
  const stored = (await view(code, toks[0]))!.settings.deck as string[];
  if (VIA_MCP) await tool((await connectSeat(toks[0], code, "host", "deal-check")).key, "game_start");
  else await run("game.start", toks[0], code);
  const dealt: string[] = Array(PLAYERS), seating: number[] = Array(PLAYERS);
  for (let i = 0; i < PLAYERS; i++) { const v = (await view(code, toks[i]))!; const mine = v.game!.mine!; dealt[mine.seat] = mine.dealt; seating[mine.seat] = i; }
  const center = [...stored]; for (const d of dealt) center.splice(center.indexOf(d), 1);
  rows.push({ order, deckOrder: stored, dealt, center, seating });
  if ((n + 1) % 25 === 0) console.log(`${n + 1} tables`);
}
if (outFile) writeFileSync(outFile, JSON.stringify(rows, null, 1));

const pct = (x: number, d: number) => `${((100 * x) / d).toFixed(1)}%`;
const pairs = (k: number) => (k * (k - 1)) / 2, N_CARDS = DECK.length; // uniform odds for the two Werewolves
const U_NO_WOLF = pairs(CENTER) / pairs(N_CARDS), U_BOTH = pairs(PLAYERS) / pairs(N_CARDS);
for (const order of ["wolves-first", "wolves-last"]) {
  const rs = rows.filter(r => r.order === order), n = rs.length;
  const noWolf = rs.filter(r => !r.dealt.includes("werewolf")).length, both = rs.filter(r => r.dealt.filter(x => x === "werewolf").length === 2).length;
  console.log(`\n${order} (stored deck ${rs[0].deckOrder.join(",")}), ${n} tables`);
  console.log(`  no wolf dealt to a player: ${noWolf} = ${pct(noWolf, n)} (uniform ${pct(U_NO_WOLF, 1)}) · both wolves at the table ${pct(both, n)} (uniform ${pct(U_BOTH, 1)})`);
  for (const role of [...new Set(DECK)]) {
    const atSeat = Array.from({ length: PLAYERS }, (_, s) => rs.filter(r => r.dealt[s] === role).length);
    const inCentre = rs.reduce((a, r) => a + r.center.filter(c => c === role).length, 0);
    const copies = DECK.filter(x => x === role).length;
    console.log(`  ${role.padEnd(9)} per seat ${atSeat.map(x => (x / n).toFixed(2)).join(" ")} · centre ${(inCentre / n).toFixed(2)}  (uniform: per seat ${(copies / N_CARDS).toFixed(2)}, centre ${((CENTER * copies) / N_CARDS).toFixed(2)})`);
  }
  const seatOf = Array.from({ length: PLAYERS }, (_, j) => Array.from({ length: PLAYERS }, (_, s) => rs.filter(r => r.seating[s] === j).length));
  console.log(`  seating: share of games each join position sits in seat 0..${PLAYERS - 1} (uniform ${(1 / PLAYERS).toFixed(2)}):`);
  seatOf.forEach((row, j) => console.log(`    joined ${j}: ${row.map(x => (x / n).toFixed(2)).join(" ")}`));
  const keys = new Map<string, number>(); for (const r of rs) { const k = r.dealt.join(",") + "|" + r.seating.join(","); keys.set(k, (keys.get(k) ?? 0) + 1); }
  console.log(`  distinct (deal, seating) outcomes: ${keys.size} of ${n}; most repeated ×${Math.max(...keys.values())}`);
}
process.exit(0);
