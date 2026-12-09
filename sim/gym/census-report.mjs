#!/usr/bin/env node
// Fold the family census game folders into one summary.
//   node sim/gym/census-report.mjs <censusDir> [out.json]
// Reads <censusDir>/<label>/game.json and result.json. Prints markdown tables; writes the numbers as JSON if asked.
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const outJson = process.argv[3];
if (!dir) { console.error("usage: census-report.mjs <censusDir> [out.json]"); process.exit(1); }

const games = [];
for (const d of fs.readdirSync(dir)) {
  const gp = path.join(dir, d, "game.json");
  if (!fs.existsSync(gp)) continue;
  try {
    const g = JSON.parse(fs.readFileSync(gp, "utf8"));
    let chat = [];
    try { chat = JSON.parse(fs.readFileSync(path.join(dir, d, "result.json"), "utf8")).chat || []; } catch {}
    if (!g.seatsResult || !g.players) continue;
    games.push({ ...g, chat });
  } catch {}
}

const side = (t) => /Werewolf/i.test(t) ? "werewolf" : /Pyre/i.test(t) ? "pyre" : /Centaur/i.test(t) ? "centaur" : "other";
const outcome = (g) => g.pyreWon ? "pyre" : (g.winningTeam || "none");
const pct = (a, b) => b ? Math.round((100 * a) / b) : null;
const cell = (a, b) => b ? `${pct(a, b)}% (${a}/${b})` : "-";
const bump = (o, k, f) => { o[k] ??= { n: 0, w: 0 }; o[k].n++; if (f) o[k].w++; };
const CLAIM = /\bI(?:'m| am| was)(?: the| a| an)? (sage|sentry|rustler|centaur|werewolf|phoenix|lure|kindler|moonsage|pickpocket|hollow sage|thief|villager)/i;

// 1. outcomes
const outcomes = {};
for (const g of games) {
  const k = `${g.model} ${g.seats}p`;
  outcomes[k] ??= { n: 0 };
  outcomes[k].n++;
  outcomes[k][outcome(g)] = (outcomes[k][outcome(g)] || 0) + 1;
}

// 2. members
const members = {};
const M = (id) => (members[id] ??= { games: 0, bySide: {}, byModelSide: {}, msgs: 0, chars: 0, first: 0, claimFirst: 0, spoke: 0, cVotes: 0, cHits: 0, randomVotes: 0 });
for (const g of games) {
  const sr = g.seatsResult;
  const firstSeat = g.chat.length ? g.chat[0].seat : null;
  for (const s of sr) {
    const m = M(s.player);
    const sd = side(s.team);
    m.games++;
    bump(m.bySide, sd, s.won);
    bump(m.byModelSide, `${g.model}/${sd}`, s.won);
    const mine = g.chat.filter((c) => c.seat === s.seat);
    m.msgs += mine.length;
    m.chars += mine.reduce((a, c) => a + (c.text || "").length, 0);
    if (mine.length) { m.spoke++; if (CLAIM.test(mine[0].text || "")) m.claimFirst++; }
    if (firstSeat === s.seat) m.first++;
    if (s.randomVote) m.randomVotes++;
    if (sd === "centaur" && s.votedFor) {
      const t = /seat (\d+)/.exec(s.votedFor);
      if (t) {
        const target = sr.find((x) => x.seat === Number(t[1]));
        if (target) { m.cVotes++; if (side(target.team) === "werewolf") m.cHits++; }
      }
    }
  }
}

// 3. paired draws: same deal + night, different seating of members
const draws = {};
for (const g of games) {
  const k = `${g.model}|${g.seats}|${g.dealSeed}`;
  (draws[k] ??= []).push(g);
}
const pairs = { total: 0, same: 0, differ: 0, byModel: {} };
const sideWinsByDraw = [];
for (const [k, gs] of Object.entries(draws)) {
  if (gs.length < 2) continue;
  const model = k.split("|")[0];
  pairs.total++;
  pairs.byModel[model] ??= { total: 0, differ: 0 };
  pairs.byModel[model].total++;
  const o = new Set(gs.map(outcome));
  if (o.size > 1) { pairs.differ++; pairs.byModel[model].differ++; } else pairs.same++;
  sideWinsByDraw.push({ draw: k, outcomes: gs.map(outcome) });
}

// 4. model comparison on centaur votes
const modelVotes = {};
for (const g of games) {
  for (const s of g.seatsResult) {
    if (side(s.team) !== "centaur" || !s.votedFor) continue;
    const t = /seat (\d+)/.exec(s.votedFor);
    const target = t && g.seatsResult.find((x) => x.seat === Number(t[1]));
    if (!target) continue;
    bump(modelVotes, g.model, side(target.team) === "werewolf");
  }
}

const errors = games.reduce((a, g) => a + (g.errors?.length || 0), 0);
const out = { games: games.length, errors, outcomes, members, pairs, modelVotes };
if (outJson) fs.writeFileSync(outJson, JSON.stringify({ ...out, sideWinsByDraw }, null, 1));

console.log(`Games: ${games.length}, runner errors: ${errors}\n`);
console.log("| Arm | Games | Centaur | Werewolf | Pyre | None |\n|---|---|---|---|---|---|");
for (const k of Object.keys(outcomes).sort()) {
  const o = outcomes[k];
  console.log(`| ${k} | ${o.n} | ${cell(o.centaur || 0, o.n)} | ${cell(o.werewolf || 0, o.n)} | ${cell(o.pyre || 0, o.n)} | ${cell(o.none || 0, o.n)} |`);
}
console.log("\n| Member | Seats | As Centaur | As Werewolf | As Pyre | Centaur votes on wolves | Msgs/game | Chars/msg | Speaks first | Claims a role in first msg |\n|---|---|---|---|---|---|---|---|---|---|");
for (const id of Object.keys(members).sort()) {
  const m = members[id];
  const s = (k) => cell(m.bySide[k]?.w || 0, m.bySide[k]?.n || 0);
  console.log(`| ${id} | ${m.games} | ${s("centaur")} | ${s("werewolf")} | ${s("pyre")} | ${cell(m.cHits, m.cVotes)} | ${(m.msgs / m.games).toFixed(1)} | ${m.msgs ? Math.round(m.chars / m.msgs) : 0} | ${pct(m.first, m.games)}% | ${pct(m.claimFirst, m.spoke)}% |`);
}
console.log("\n| Member | Opus Centaur | Opus Werewolf | Sonnet Centaur | Sonnet Werewolf |\n|---|---|---|---|---|");
for (const id of Object.keys(members).sort()) {
  const b = members[id].byModelSide;
  const s = (k) => cell(b[k]?.w || 0, b[k]?.n || 0);
  console.log(`| ${id} | ${s("opus/centaur")} | ${s("opus/werewolf")} | ${s("sonnet/centaur")} | ${s("sonnet/werewolf")} |`);
}
console.log(`\nPaired draws (same deal and night, different members in the seats): ${pairs.total}; outcome differed in ${cell(pairs.differ, pairs.total)}`);
for (const [m, p] of Object.entries(pairs.byModel)) console.log(`  ${m}: differed in ${cell(p.differ, p.total)}`);
console.log("\nCentaur-team votes landing on a Werewolf-team seat, by model:");
for (const [m, v] of Object.entries(modelVotes)) console.log(`  ${m}: ${cell(v.w, v.n)}`);
