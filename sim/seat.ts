/**
 * One seat's door into the agent brain (sim/ai-runner.ts --brain agent): an agent that plays a whole game for ONE seat
 * runs this, answers the turn it prints, and runs it again until the game is over.
 *   npx tsx sim/seat.ts <queueDir> <roomCode or game label> <seat>
 * Blocks until this seat has a turn without an answer (or about 90 seconds pass: a longer call may be moved to the
 * background by the agent's shell, which delays the answer), then prints it: the whole request the
 * first time, only the turn's own message afterwards (the system prompt does not change within a game). Prints
 * GAME OVER once the runner has marked the room ended. Never prints anything of another seat.
 */
import { existsSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
const [dir, codeOrLabel, seat] = process.argv.slice(2);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const PART = 24_000;
const until = Date.now() + 90_000;
// A game label resolves to its room code once the runner has created the room (<label>.code).
let code = /^[A-Z]{4}$/.test(codeOrLabel) ? codeOrLabel : "";
while (!code) {
  const f = `${dir}/${codeOrLabel}.code`;
  if (existsSync(f)) code = readFileSync(f, "utf8").trim();
  else if (Date.now() > until) { console.log("The game has not started yet. Run the same command again."); process.exit(0); }
  else await sleep(1000);
}
const seen = `${dir}/${code}-${seat}.seen`;
for (;;) {
  const mine = readdirSync(dir).filter(f => f.startsWith(`${code}-${seat}-`) && f.endsWith(".md")).map(f => f.slice(0, -3)).filter(id => !existsSync(`${dir}/${id}.answer`)).sort();
  if (mine.length) {
    const id = mine[0];
    const rest = `${dir}/${id}.rest`;
    if (existsSync(rest)) {
      const text = readFileSync(rest, "utf8");
      const cut = text.length > PART ? text.lastIndexOf("\n", PART) : text.length;
      if (cut < text.length) writeFileSync(rest, text.slice(cut + 1)); else unlinkSync(rest);
      console.log(`The next part of this turn:\n\n${text.slice(0, cut)}\n\n${cut < text.length ? "(Run the same command again for the next part.)" : `That was all of it. Now write your answer, ONE JSON object and nothing else, to ${dir}/${id}.answer`}`);
      process.exit(0);
    }
    const text = readFileSync(`${dir}/${id}.md`, "utf8");
    const first = !existsSync(seen);
    writeFileSync(seen, "1");
    // The question first ("# Now: ..."), then the context: a cut-off output then loses old context, not the question.
    const full = text.slice(text.indexOf("# USER MESSAGE"));
    const at = full.lastIndexOf("# Now:");
    const user = at > 0 ? `# USER MESSAGE (the question of this turn first, its context after it)\n\n${full.slice(at)}\n\n## Context for this turn\n\n${full.slice("# USER MESSAGE".length, at).trim()}` : full;
    const head = `Write your answer for this turn, ONE JSON object and nothing else, to ${dir}/${id}.answer`;
    // First turn: the question, then this seat's own style, then the rules. If the output is cut, what is cut is the rules' tail.
    const system = text.slice(text.indexOf("# SYSTEM PROMPT"), text.indexOf("# USER MESSAGE"));
    const own = system.lastIndexOf("# Your own way of playing");
    const ordered = own > 0 ? `${system.slice(own).trim()}\n\n${system.slice(0, own)}` : system;
    const whole = first ? `${head}\n\n${user}\n\n${ordered}` : `${head}\n(The system prompt is unchanged since your first turn.)\n\n${user}`;
    // An agent's shell cuts an output of about 30,000 characters, and seats then went looking for the rest in files.
    // So a long turn comes in parts: the same command prints the next one while this turn has no answer.
    if (whole.length > PART) {
      const cut = whole.lastIndexOf("\n", PART);
      writeFileSync(rest, whole.slice(cut + 1));
      console.log(`THIS TURN COMES IN PARTS. Run the same command again to read the next part, before you answer.\n\n${whole.slice(0, cut)}\n\n(Run the same command again for the next part.)`);
    } else console.log(whole);
    process.exit(0);
  }
  if (existsSync(`${dir}/${code}.ended`)) { console.log("GAME OVER: the game has ended. Stop now and reply with the word done."); process.exit(0); }
  if (Date.now() > until) { console.log("No turn for you yet (the others are still talking). Run the same command again."); process.exit(0); }
  await sleep(300);
}
