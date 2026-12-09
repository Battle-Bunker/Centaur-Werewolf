// Writes the generation-0 census spec (docs/design/ai-family.md, section 9): waves of games in which the eight seed
// members are seated without replacement. Every deal (dealSeed = nightSeed) is played twice with different seatings.
//   node sim/gym/census-spec.mjs > sim/gym/census.json
const M = ["ledger", "prosecutor", "shepherd", "storyteller", "skeptic", "sphinx", "gambler", "mouse"];
let s = 20261209; const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const games = [];
// Wave shape: odd waves 4 five-seat games (20 seats), even waves 3 six-seat games (18 seats); models alternate in pairs of waves.
for (let w = 1; w <= 140; w++) {
  const n = w % 2 ? 5 : 6, k = w % 2 ? 4 : 3, model = Math.floor((w - 1) / 2) % 2 ? "sonnet" : "opus";
  for (let i = 0; i < k; i += 2) {
    const seed = 1000 + w * 10 + i, perm = shuffle(M);
    games.push({ label: `c${w}-${i + 1}`, wave: w, recommended: n, model, scenario: { dealSeed: seed, seed }, players: perm.slice(0, n) });
    if (i + 1 < k) games.push({ label: `c${w}-${i + 2}`, wave: w, recommended: n, model, scenario: { dealSeed: seed, seed }, players: perm.slice(8 - n).reverse() });
  }
  if (k % 2) { const g = games[games.length - 1]; const prev = games.findLast(x => x.recommended === n && x.wave < w && x.wave % 4 === w % 4 && x.label.endsWith("-3")); /* unpaired third game: its twin is in the next wave of the same shape and model */ if (prev && !prev.twin) { g.scenario = { ...prev.scenario }; g.players = shuffle(M).slice(0, n); g.twin = prev.label; prev.twin = g.label; } }
}
console.log(JSON.stringify({ defaults: { playtest: true, timers: { dusk: 150, day: 900, vote: 180 }, note: "family census g0" }, games }, null, 1));
