// Counterfactual vote test: re-ask the vote turns of Centaur-team seats with the aid removed or added.
// For every game in sim/runs/da3, takes each vote request of a seat DEALT a Centaur-team card, strips any claim
// ledger, and writes three variants: base (no aid), ledger, ledger+liars. Variants are spread over batches so no
// batch sees the same situation twice. Usage: npx tsx sim/cf-build.ts <outDir> <batches>
import fs from "node:fs";
import path from "node:path";
import { ROLE } from "../shared/roles";
import { claimLedger, type LedgerMsg } from "../shared/claims";

const [outDir, nb] = [process.argv[2] ?? "/tmp/cf", Number(process.argv[3] ?? 18)];
const runs = "sim/runs/da3";
const items: { id: string; game: string; seat: number; prompt: (v: string) => string; wolfSeats: number[]; phxSeat: number | null }[] = [];
const WOLFISH = new Set(["Werewolf", "Hollow Sage"]);
for (const label of fs.readdirSync(runs).sort()) {
  const dir = path.join(runs, label);
  if (!fs.existsSync(path.join(dir, "game.json"))) continue;
  const g = JSON.parse(fs.readFileSync(path.join(dir, "game.json"), "utf8"));
  if (g.errors?.length) continue;
  const seats = g.seatsResult as { seat: number; dealt: string; held: string; team: string }[];
  const centaurDealt = new Set(seats.filter(s => ["Sage", "Echo", "Sentry", "Centaur", "Rustler"].includes(s.dealt)).map(s => s.seat));
  const deck = Object.entries((g.deck as string[]).reduce((m: Record<string, number>, id) => ((m[id] = (m[id] ?? 0) + 1), m), {}))
    .map(([id, copies]) => ({ id, name: ROLE[id]?.name ?? id, team: ROLE[id]?.team ?? "", copies }));
  for (const line of fs.readFileSync(path.join(dir, "requests.jsonl"), "utf8").split("\n").filter(Boolean)) {
    const r = JSON.parse(line);
    if (r.kind !== "vote" || !centaurDealt.has(r.seat)) continue;
    let user: string = r.user.replace(/# Claim ledger[\s\S]*?(?=# Your notes)/, "");
    const players = [...user.matchAll(/seat (\d+) (\w+)/g)].map(m => ({ seat: Number(m[1]), name: m[2] }))
      .filter((p, i, a) => a.findIndex(q => q.seat === p.seat) === i);
    const chat: LedgerMsg[] = [...user.matchAll(/^\[(\d+)\] (\w+) \(seat (\d+)\): (.*)$/gm)].map(m => ({ n: Number(m[1]), from: m[2], seat: Number(m[3]), text: m[4], phase: "day" }));
    const ledger = (liarTeams: boolean) => claimLedger({ chat, deck, players, center: g.center, you: r.seat, liarTeams });
    const variants: Record<string, string> = { base: "", ledger: ledger(false), liars: ledger(true) };
    const id = `${label}-s${r.seat}`;
    items.push({
      id, game: label, seat: r.seat,
      prompt: v => `${r.system}\n\n=== USER MESSAGE ===\n${user.replace("# Your notes", `${variants[v] ? variants[v] + "\n" : ""}# Your notes`)}`,
      wolfSeats: seats.filter(s => WOLFISH.has(s.held)).map(s => s.seat),
      phxSeat: seats.find(s => s.held === "Phoenix")?.seat ?? null,
    });
  }
}
fs.mkdirSync(outDir, { recursive: true });
const V = ["base", "ledger", "liars"];
const key: Record<string, unknown>[] = [];
// item i variant k goes to batch (i + 6k) mod nb: a batch never sees one situation twice (nb >= 13) and mixes variants
items.sort((a, b) => (a.id < b.id ? -1 : 1));
items.forEach((it, i) => V.forEach((v, k) => {
  const b = (i + k * 6) % nb;
  const f = path.join(outDir, `b${b}`, `${it.id}-${v}.md`);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, it.prompt(v));
  key.push({ file: f, id: it.id, game: it.game, seat: it.seat, variant: v, wolfSeats: it.wolfSeats, phxSeat: it.phxSeat });
}));
fs.writeFileSync(path.join(outDir, "key.json"), JSON.stringify(key, null, 1));
console.log(`${items.length} vote situations x 3 variants -> ${key.length} prompts in ${nb} batches under ${outDir}`);
