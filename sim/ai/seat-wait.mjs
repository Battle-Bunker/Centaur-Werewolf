// The seat side of the queue brain (sim/ai-runner.ts --brain queue): blocks until this seat's next turn is asked,
// prints it, and exits. Usage: node sim/ai/seat-wait.mjs <seat folder> [max seconds, default 500]
import { existsSync, readdirSync, readFileSync } from "node:fs";
const [dir, maxS = "500"] = process.argv.slice(2);
const until = Date.now() + Number(maxS) * 1000;
const sleep = ms => new Promise(r => setTimeout(r, ms));
while (Date.now() < until) {
  if (existsSync(dir)) {
    const ks = readdirSync(dir).flatMap(f => { const m = f.match(/^(\d+)\.req\.json$/); return m ? [Number(m[1])] : []; }).sort((a, b) => a - b);
    const k = ks.find(k => !existsSync(`${dir}/${k}.ans.json`));
    if (k !== undefined) {
      const r = JSON.parse(readFileSync(`${dir}/${k}.req.json`, "utf8"));
      console.log(`=== TURN ${k} (${r.kind}); answer within ${Math.max(0, Math.round((Date.parse(r.deadline) - Date.now()) / 1000))} s by writing ONLY the JSON object to: ${dir}/${k}.ans.json ===`);
      if (r.system) console.log(`\n--- YOUR STANDING INSTRUCTIONS (the system prompt; it applies to every later turn too) ---\n${r.system}\n--- END OF STANDING INSTRUCTIONS ---\n`);
      console.log(r.user);
      process.exit(0);
    }
    if (existsSync(`${dir}/done`)) { console.log("=== GAME OVER: the game has ended. Stop now. ==="); process.exit(0); }
  }
  await sleep(500);
}
console.log("=== NOTHING YET: run the same command again. ===");
