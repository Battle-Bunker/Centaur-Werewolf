/**
 * One seat's door into the agent brain (sim/ai-runner.ts --brain agent): an agent that plays a whole game for ONE seat
 * runs this, answers the turn it prints, and so on until the game is over.
 *   npx tsx sim/seat.ts <queueDir> <roomCode or game label> <seat>              waits for the next turn and prints it
 *   npx tsx sim/seat.ts <queueDir> <roomCode or game label> <seat> <<'JSON'     answers the turn it printed last, then
 *   {...}                                                                       waits for the next one and prints it
 *   JSON
 * Answer and wait are one command, because every command makes the agent read its whole memory again: that is most of
 * what a seat costs. It names no file, so that no seat goes looking in the queue. Blocks until this seat has a turn (or
 * about 100 seconds pass: a longer call may be moved to the background by the agent's shell, which delays the answer).
 * The first turn is the whole request; later ones only the turn's own message, which holds what is new. Prints GAME OVER
 * once the runner has marked the room ended. Never prints anything of another seat.
 */
import { existsSync, fstatSync, readdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import { extractJson } from "../shared/ai.ts";
const [dir, codeOrLabel, seat] = process.argv.slice(2);
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const PART = 24_000;
const until = Date.now() + 100_000;
// A game label resolves to its room code once the runner has created the room (<label>.code).
let code = /^[A-Z]{4}$/.test(codeOrLabel) ? codeOrLabel : "";
while (!code) {
  const f = `${dir}/${codeOrLabel}.code`;
  if (existsSync(f)) code = readFileSync(f, "utf8").trim();
  else if (Date.now() > until) { console.log("The game has not started yet. Run the same command again."); process.exit(0); }
  else await sleep(1000);
}
const seen = `${dir}/${code}-${seat}.seen`;
/** The turn printed last and not yet answered. */
const current = `${dir}/${code}-${seat}.current`;
const HOW = "Answer with the same command and your ONE JSON object on its standard input (<<'JSON' ... JSON). It then waits for your next turn and prints it.";
const given = (() => { try { const st = fstatSync(0); return st.isFIFO() || st.isFile() || st.isSocket() ? readFileSync(0, "utf8").trim() : ""; } catch { return ""; } })();
if (given) {
  const id = existsSync(current) ? readFileSync(current, "utf8") : "";
  if (!id) console.log("(No turn was waiting for an answer: this one was dropped.)");
  else {
    try { extractJson(given); } catch (e) { console.log(`NOT SENT: ${(e as Error).message}. Answer again with one valid JSON object (quotes inside a string need a backslash).`); process.exit(0); }
    writeFileSync(`${dir}/${id}.part`, given); renameSync(`${dir}/${id}.part`, `${dir}/${id}.answer`); // whole or not at all: the runner polls for it
    unlinkSync(current);
  }
}
for (;;) {
  const mine = readdirSync(dir).filter(f => f.startsWith(`${code}-${seat}-`) && f.endsWith(".md")).map(f => f.slice(0, -3)).filter(id => !existsSync(`${dir}/${id}.answer`)).sort();
  if (mine.length) {
    const id = mine.find(x => x.includes("-vote-")) ?? mine[0]; // a turn to speak left over when the vote opens is dead
    writeFileSync(current, id);
    const rest = `${dir}/${id}.rest`;
    if (existsSync(rest)) {
      const text = readFileSync(rest, "utf8");
      const cut = text.length > PART ? text.lastIndexOf("\n", PART) : text.length;
      if (cut < text.length) writeFileSync(rest, text.slice(cut + 1)); else unlinkSync(rest);
      console.log(`The next part of this turn:\n\n${text.slice(0, cut)}\n\n${cut < text.length ? "(Run the same command again for the next part.)" : `That was all of it. ${HOW}`}`);
      process.exit(0);
    }
    const text = readFileSync(`${dir}/${id}.md`, "utf8");
    const first = !existsSync(seen);
    writeFileSync(seen, "1");
    // The question first ("# Now: ..."), then the context: a cut-off output then loses old context, not the question.
    const full = text.slice(text.indexOf("# USER MESSAGE"));
    const at = full.lastIndexOf("# Now:");
    const user = at > 0 ? `# YOUR TURN (the question first, then what is new)\n\n${full.slice(at)}\n\n## Context for this turn\n\n${full.slice("# USER MESSAGE".length, at).trim()}` : full;
    const head = first ? HOW : "";
    // First turn: the question, then this seat's own style, then the rules. If the output is cut, what is cut is the rules' tail.
    const system = text.slice(text.indexOf("# SYSTEM PROMPT"), text.indexOf("# USER MESSAGE"));
    const own = system.lastIndexOf("# Your own way of playing");
    const ordered = own > 0 ? `${system.slice(own).trim()}\n\n${system.slice(0, own)}` : system;
    const whole = first ? `${head}\n\n${user}\n\n${ordered}` : user;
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
