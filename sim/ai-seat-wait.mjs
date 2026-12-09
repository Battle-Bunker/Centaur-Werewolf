// Waits for this seat's next unanswered turn (sim/ai-runner.ts --brain file). Prints its path, "GAME OVER", or "WAITING".
// usage: node sim/ai-seat-wait.mjs <queue>/<label>/seat-<n> [maxSeconds=540]
import { existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
const [dir, max = "540"] = process.argv.slice(2);
const until = Date.now() + Number(max) * 1000;
for (;;) {
  if (existsSync(dir)) {
    const open = readdirSync(dir).filter(f => /^turn-\d+\.md$/.test(f)).map(f => Number(f.match(/\d+/)[0])).filter(k => !existsSync(join(dir, `turn-${k}.answer.json`))).sort((a, b) => a - b);
    if (open.length) { console.log(join(dir, `turn-${open[0]}.md`)); process.exit(0); }
  }
  if (existsSync(join(dirname(dir), "DONE"))) { console.log("GAME OVER"); process.exit(0); }
  if (Date.now() > until) { console.log("WAITING (nothing yet: run this command again)"); process.exit(0); }
  await new Promise(r => setTimeout(r, 1000));
}
