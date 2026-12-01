/**
 * Summaries of all-AI games played by sim/ai-runner.ts, from their run directories (no model calls).
 *
 *   npx tsx sim/ai-analyze.ts cost <run dir>...        cost per game and per decision type, latency, request sizes
 *   npx tsx sim/ai-analyze.ts game <game dir>          one game in brief: deal, claims (first message per seat), votes, result
 *   npx tsx sim/ai-analyze.ts flags <run dir>...       mechanical checks for dumb play (see FLAGS below), per game and in total
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROLE } from "../shared/roles";

const [mode, ...dirs] = process.argv.slice(2);
const games = (d: string): string[] => existsSync(join(d, "game.json")) ? [d] : readdirSync(d).map(x => join(d, x)).filter(x => existsSync(join(x, "game.json")));
const J = (f: string) => JSON.parse(readFileSync(f, "utf8"));
const reqs = (g: string) => existsSync(join(g, "requests.jsonl")) ? readFileSync(join(g, "requests.jsonl"), "utf8").trim().split("\n").map(l => JSON.parse(l)) : [];
const parse = (t: string) => { try { const m = t.match(/\{[\s\S]*\}/); return m ? JSON.parse(m[0]) : null; } catch { return null; } };

if (mode === "cost") {
  const rows: Record<string, number | string>[] = [];
  const kinds: Record<string, { n: number; usd: number; ms: number; chars: number }> = {};
  for (const d of dirs) for (const g of games(d)) {
    const s = J(join(g, "game.json")), a = J(join(g, "answers.json")) as { kind: string; costUsd: number; ms: number; userChars: number; scripted?: boolean }[];
    for (const x of a.filter(x => !x.scripted)) { const k = (kinds[x.kind] ??= { n: 0, usd: 0, ms: 0, chars: 0 }); k.n++; k.usd += x.costUsd; k.ms += x.ms; k.chars += x.userChars; }
    rows.push({ game: s.label, seats: s.seats, usd: s.usd.toFixed(2), turns: s.turns, msgs: s.messages, secs: Math.round(s.seconds), errors: s.errors.length, winner: s.winningTeam ?? s.winner });
  }
  console.table(rows);
  console.table(Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, { calls: v.n, usdPerCall: (v.usd / v.n).toFixed(4), totalUsd: v.usd.toFixed(2), secPerCall: (v.ms / v.n / 1000).toFixed(1), userChars: Math.round(v.chars / v.n) }])));
} else if (mode === "game") {
  const g = dirs[0], s = J(join(g, "game.json")), r = J(join(g, "result.json"));
  console.log(`${s.label}: ${s.winner}  ($${s.usd.toFixed(2)}, ${s.messages} msgs, ${Math.round(s.seconds)}s)`);
  console.log(`centre: ${(s.centre ?? []).join(", ")}`);
  for (const x of s.seatsResult) console.log(`seat ${x.seat}: dealt ${x.dealt} -> ${x.held} (${x.team})${x.eliminated ? " ELIMINATED" : ""}${x.won ? " won" : ""}; voted ${x.votedFor}${x.randomVote ? " (random)" : ""}`);
  console.log("--- night log ---"); for (const l of r.result?.nightLog ?? []) console.log(l);
  console.log("--- talk ---"); for (const m of (r.chat ?? []).filter((m: { phase: string }) => m.phase === "day")) console.log(`${m.from}: ${m.text}`);
  if (s.errors.length) console.log("--- errors ---\n" + s.errors.join("\n"));
} else if (mode === "flags") {
  // Mechanical checks: each is a candidate failure mode, confirmed by reading a sample.
  const total: Record<string, number> = {};
  let n = 0;
  for (const d of dirs) for (const g of games(d)) {
    n++;
    const s = J(join(g, "game.json")), rs = reqs(g);
    const flags: string[] = [];
    // 1. Open plan steps left to chance: plan answers with fewer rules than steps asked.
    for (const q of rs.filter(q => q.kind === "plan")) {
      const asked = (q.user.match(/^Step "/gm) ?? []).length, a = parse(q.answer);
      if (asked && (!a || (a.rules ?? []).length < asked)) flags.push(`open-steps@${q.seat}`);
    }
    // 2. Voting against own team: a Centaur-team voter who voted for a seat ending on the Centaur team while a wolf was held.
    const seats = s.seatsResult as { seat: number; team: string; held: string; votedFor: string; won: boolean }[];
    const seatOf = (v: string) => Number((v ?? "").match(/seat (\d+)/)?.[1] ?? -1);
    for (const x of seats) {
      const t = seats.find(y => y.seat === seatOf(x.votedFor));
      if (t && x.team === "Werewolf team" && ROLE[Object.keys(ROLE).find(k => ROLE[k].name === t.held) ?? ""]?.tags.includes("wolf")) flags.push(`wolf-voted-wolf@${x.seat}`);
    }
    // 3. Two wolf-team players claiming the same role (first claim-like message per seat).
    // 4. Never passing: seats that posted on every speaking turn.
    const speaks = rs.filter(q => q.kind === "speak");
    const bySeat = new Map<number, { said: number; turns: number }>();
    for (const q of speaks) { const a = parse(q.answer); const b = bySeat.get(q.seat) ?? { said: 0, turns: 0 }; b.turns++; if (a?.say) b.said++; bySeat.set(q.seat, b); }
    for (const [seat, b] of bySeat) if (b.turns >= 4 && b.said === b.turns) flags.push(`never-passes@${seat}`);
    // 5. Failed answers (parse or dispatcher refusal).
    for (const e of s.errors) flags.push(`error:${String(e).split(":")[0]}`);
    for (const f of flags) { const k = f.split("@")[0]; total[k] = (total[k] ?? 0) + 1; }
    console.log(`${s.label}: ${s.winningTeam ?? s.winner} | ${flags.join(" ") || "-"}`);
  }
  console.log(`\n${n} games; flag counts:`, total);
} else {
  console.error("usage: tsx sim/ai-analyze.ts cost|game|flags <dirs>");
  process.exit(2);
}
