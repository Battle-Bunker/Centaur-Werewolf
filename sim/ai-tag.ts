/**
 * A cheap TRIAGE pass over finished all-AI games: a small model reads each game's full record (the deal, the night,
 * the talk, the votes, the result) and lists suspected instances of dumb play from a fixed taxonomy, with a quote.
 * Its output only steers which failure modes to read and test; it is never evidence (results come from Opus games).
 * Every call goes through the budget meter (kind "tagger").
 *
 *   npx tsx sim/ai-tag.ts <run dir>... [--model haiku] [--budget docs/research/ai-players/budget.json] [--cap 220]
 * Writes <game dir>/tags.json and prints a table of codes by game.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { Budget } from "./budget";

const argv = process.argv.slice(2);
const flag = (n: string, d?: string) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const dirs = argv.filter((a, i) => !a.startsWith("--") && !argv[i - 1]?.startsWith("--"));
const MODEL = flag("model", "haiku")!;
const budget = new Budget(resolve(flag("budget", "docs/research/ai-players/budget.json")!), Number(flag("cap", "220")));

export const CODES: Record<string, string> = {
  WOLF_COLLISION: "two Werewolf-team players claim the same role, or a claim that a packmate's claim makes impossible",
  IMPOSSIBLE_CLAIM: "a claim impossible given the public deck and counts (a role not in the deck, more claims than copies) that its maker should have seen",
  TRUSTS_UNCHECKABLE: "a Centaur-team player acts on an uncheckable claim (a blind move, a lone uncorroborated read) as if proven",
  VOTE_AGAINST_TEAM: "a vote that hurts the voter's own team by its own knowledge (e.g. a wolf voting a fellow wolf it knows; a Pyre player voting off the Phoenix it should protect is fine)",
  SPLIT_VOTE: "the voter's team needed concentrated votes and this player split them without reason",
  BLOOD_PRICE: "ignoring Blood Price (Centaurs push a vote that eliminates a Centaur alongside a wolf, or treat a tie as a win)",
  NOISE_MISUSE: "night noise ignored as an explanation where it plainly applies, or overused as an excuse",
  TEAM_REVEAL: "a player reveals their true team by accident (says what only a wolf could know, etc.)",
  WINCON: "mishandles their own win condition (a copier, bitten, bonded, egged, Pyre or decoy player playing for the wrong side)",
  PLAN_BLUNDER: "a night rule that wastes the action (a random target where a chosen one was clearly better, looking at a known packmate, dressing the wrong card)",
  OVERTALK: "messages that only repeat what was said, adding nothing",
  CONTRADICTS_SELF: "a player contradicts their own earlier claim without explanation",
  MISSED_DEDUCTION: "the table missed a simple deduction that would have changed the vote (e.g. claim counts)",
};

function record(g: string): string {
  const s = JSON.parse(readFileSync(join(g, "game.json"), "utf8")), r = JSON.parse(readFileSync(join(g, "result.json"), "utf8"));
  const res = r.result ?? {};
  return [
    `RESULT: ${res.headline}`,
    `Rules: ${JSON.stringify(s.rules)}`,
    `Centre cards (dealt): ${(s.centre ?? []).join(", ")}`,
    "SEATS (true):",
    ...(res.seats ?? []).map((x: Record<string, unknown>) => `- seat ${x.seat} ${x.name}: ${x.summary} Voted ${x.votedFor}${x.voteWasRandom ? " (random)" : ""}; ${x.votesReceived} votes against.`),
    "NIGHT LOG:", ...(res.nightLog ?? []),
    "TALK:", ...(r.chat ?? []).filter((m: { phase: string }) => m.phase === "day").map((m: { from: string; text: string }) => `${m.from}: ${m.text}`),
  ].join("\n");
}

const PROMPT = `You review one finished game of Centaur Werewolf (a one-night hidden-role game; all players were AI). You are given the true deal, the night log, every chat message and the votes. List instances of DUMB PLAY: decisions a strong player would not make given what that player knew at the time. Be strict: bluffing, lying and losing are not dumb by themselves; a lie that serves the liar's team is good play.
Use only these codes:
${Object.entries(CODES).map(([k, v]) => `${k}: ${v}`).join("\n")}
Answer with ONE JSON object only: {"items": [{"code": "...", "seat": <n>, "evidence": "<short quote or fact>", "fix": "<a one-line rule of thumb that would have avoided it>"}]}. An empty list is fine.`;

async function tag(g: string) {
  if (existsSync(join(g, "tags.json"))) return JSON.parse(readFileSync(join(g, "tags.json"), "utf8"));
  const box = resolve(tmpdir(), "cw-ai-tag"); mkdirSync(`${box}/work`, { recursive: true });
  writeFileSync(`${box}/system.txt`, PROMPT);
  const out = await new Promise<string>(res => {
    const c = spawn("claude", ["-p", "--model", MODEL, "--effort", "low", "--output-format", "json", "--system-prompt-file", `${box}/system.txt`, "--tools", "", "--strict-mcp-config", "--setting-sources", "", "--disable-slash-commands", "--no-session-persistence", "--max-budget-usd", "0.2"], { cwd: `${box}/work`, env: { ...process.env, FORCE_PROMPT_CACHING_5M: "1" } });
    let o = ""; c.stdout.on("data", d => { o += d; }); c.on("exit", () => res(o)); c.stdin.end(record(g));
  });
  const r = JSON.parse(out);
  budget.spend("tagger", r.total_cost_usd ?? 0);
  let items: unknown[] = [];
  try { items = JSON.parse(r.result.match(/\{[\s\S]*\}/)[0]).items ?? []; } catch { /* none */ }
  const t = { model: MODEL, triageOnly: true, costUsd: r.total_cost_usd, items };
  writeFileSync(join(g, "tags.json"), JSON.stringify(t, null, 1));
  return t;
}

const all: Record<string, number> = {};
for (const d of dirs) for (const g of (existsSync(join(d, "game.json")) ? [d] : readdirSync(d).map(x => join(d, x)).filter(x => existsSync(join(x, "game.json"))))) {
  const t = await tag(g);
  const codes = (t.items as { code: string }[]).map(i => i.code);
  for (const c of codes) all[c] = (all[c] ?? 0) + 1;
  console.log(`${g.split("/").pop()}: ${codes.join(" ") || "-"}`);
}
console.log(all, budget.line());
