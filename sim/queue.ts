/**
 * Lists the turns waiting in a queue brain's directory (sim/ai-runner.ts --brain queue --queue <dir>): one line per
 * request without an answer, soonest deadline first. `--claim` marks the listed ones as taken so a second listing skips
 * them while their players think.
 *   npx tsx sim/queue.ts <dir> [--claim] [--max 40]
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
const [dir, ...rest] = process.argv.slice(2);
const claim = rest.includes("--claim");
const max = Number(rest[rest.indexOf("--max") + 1]) || 60;
const waiting = readdirSync(dir).filter(f => f.endsWith(".md")).map(f => f.slice(0, -3))
  .filter(id => !existsSync(`${dir}/${id}.answer`) && !existsSync(`${dir}/${id}.taken`))
  .map(id => ({ id, deadline: readFileSync(`${dir}/${id}.md`, "utf8").match(/deadline (\S+)/)?.[1] ?? "" }))
  .sort((a, b) => a.deadline.localeCompare(b.deadline)).slice(0, max);
for (const w of waiting) { if (claim) writeFileSync(`${dir}/${w.id}.taken`, new Date().toISOString()); console.log(w.id); }
