#!/usr/bin/env node
/**
 * One AI seat's side of the seat brain (sim/ai-runner.ts --brain seat): a model playing ONE seat calls
 *   node sim/ai-seat.mjs next <queue>/<label>/seat-<n> [--wait 100]
 * which blocks until that seat has a new turn and prints it (the system prompt only when it is new for this seat),
 * then answers it with
 *   node sim/ai-seat.mjs answer <seatDir> <id>   (the answer JSON on stdin)
 * "next" prints GAME OVER once the game has ended, and WAITING if nothing came within --wait seconds.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";

const [mode, dir, a3] = process.argv.slice(2);
const waitS = Number(process.argv.includes("--wait") ? process.argv[process.argv.indexOf("--wait") + 1] : 100);
const RULES = `You are playing ONE seat of a Centaur Werewolf research play-test through a turn queue. Play to win for your own team, as a strong, thoughtful human player would.
How to play: answer each TURN with the heredoc command shown at its end (your ONE JSON object between the markers), then run
  node sim/ai-seat.mjs next "SEATDIR" --wait 100     (Bash timeout 130000 ms)
again. On WAITING run it again; on GAME OVER stop and reply "done". Answer promptly: a late answer is lost.
Strict rules, or the experiment is void: use ONLY these two commands; do not read, list or search any other file or directory
(not the repo, other seats, docs or logs); everything you know comes from your own turns; keep private reasoning in "notes".`;
const sleep = ms => new Promise(r => setTimeout(r, ms));

if (mode === "next") {
  const until = Date.now() + waitS * 1000;
  for (;;) {
    const open = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith(".req.json")).map(f => f.slice(0, -9)).filter(id => !existsSync(join(dir, `${id}.ans`)) && !existsSync(join(dir, `${id}.late`))).sort() : [];
    if (open.length) {
      const id = open[0];
      const r = JSON.parse(readFileSync(join(dir, `${id}.req.json`), "utf8"));
      const h = createHash("sha1").update(r.system).digest("hex");
      const seen = existsSync(join(dir, ".sys")) ? readFileSync(join(dir, ".sys"), "utf8") : "";
      const left = Math.round((r.deadline - Date.now()) / 1000);
      const out = [`TURN id=${id} kind=${r.kind} seat=${r.seat} (answer within ${left}s)`];
      if (!seen) out.push(RULES.replaceAll("SEATDIR", dir));
      if (seen !== h) { out.push("=== SYSTEM PROMPT (your standing instructions for this game) ===", r.system); writeFileSync(join(dir, ".sys"), h); }
      else out.push("(System prompt unchanged since your last turn.)");
      out.push("=== REQUEST ===", r.user, "=== END ===", `Answer with: node sim/ai-seat.mjs answer ${dir} ${id} <<'JSON'`, "<your one JSON object>", "JSON");
      console.log(out.join("\n"));
      process.exit(0);
    }
    if (existsSync(join(dirname(dir), "DONE"))) { console.log("GAME OVER. Stop now and reply with one line: done."); process.exit(0); }
    if (Date.now() > until) { console.log("WAITING: no turn yet, but the game is NOT over. Run the same next command again now. Stop only on GAME OVER."); process.exit(0); }
    await sleep(500);
  }
} else if (mode === "answer") {
  const text = readFileSync(0, "utf8").trim();
  try { JSON.parse(text); } catch { console.log("NOT VALID JSON: fix it and answer again."); process.exit(1); }
  if (existsSync(join(dir, `${a3}.late`))) { console.log("Too late: that turn was dropped. Run next."); process.exit(0); }
  writeFileSync(join(dir, `${a3}.ans`), text);
  console.log("ok. Run next.");
} else { console.error("usage: next <seatDir> | answer <seatDir> <id>"); process.exit(2); }
