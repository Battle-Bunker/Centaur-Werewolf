#!/usr/bin/env node
/**
 * One MCP tool call for an external seat (sim/arena.ts --external): node sim/ext/cw.mjs <seat.json> <tool> ['<json>']
 *   tool "debrief" with a JSON object ends the seat (written where the runner waits for it).
 * Prints what an MCP client would show the model: the tool's text content (prefixed "ERROR:" when isError).
 * Every call is appended to the seat's calls.jsonl log (time, tool, arguments, answer). No repo imports.
 */
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
const [seatFile, name, json] = process.argv.slice(2);
if (!seatFile || !name) { console.error("usage: node cw.mjs <seat.json> <tool> ['<json arguments>']"); process.exit(2); }
const seat = JSON.parse(readFileSync(seatFile, "utf8"));
let args = {};
if (json) { try { args = JSON.parse(json); } catch (e) { console.log(`ERROR: the arguments are not valid JSON (${e.message})`); process.exit(0); } }
const logCall = (answer, ms) => appendFileSync(seat.log, JSON.stringify({ t: Date.now(), tool: name, args, ms, answer: answer.slice(0, 4000) }) + "\n");
if (name === "debrief") { writeFileSync(seat.debriefFile, JSON.stringify(args, null, 1)); logCall("debrief saved", 0); console.log("Debrief saved. Your participation is over."); process.exit(0); }
if (seat.denied.includes(name)) { const a = `ERROR: tool ${name} is not available to you.`; logCall(a, 0); console.log(a); process.exit(0); }
const t0 = Date.now();
let out;
try {
  const method = name === "--tools" ? "tools/list" : "tools/call";
  // --direct runs only: the seat's grant code for its table (the shim adds it itself otherwise). Account tools take none.
  if (seat.grant && args.grant === undefined && !/^(account_|rooms_list|grant_|room_create|room_join|preset_(import|rename|duplicate|delete))/.test(name)) args.grant = seat.grant;
  const res = await fetch(seat.mcpUrl, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${seat.key}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: method === "tools/list" ? {} : { name, arguments: args } }) });
  const body = await res.json().catch(() => null);
  if (!body) out = `ERROR: HTTP ${res.status} with no readable answer`;
  else if (body.error) out = `ERROR: ${body.error.message}`;
  else if (method === "tools/list") out = body.result.tools.filter(t => !seat.denied.includes(t.name)).map(t => `${t.name}\n    ${t.description}\n    arguments: ${JSON.stringify(t.inputSchema.properties ?? {})}`).join("\n");
  else out = (body.result.isError ? "ERROR: " : "") + body.result.content.map(c => c.text ?? "").join("\n");
} catch (e) { out = `ERROR: ${e.message}`; }
logCall(out, Date.now() - t0);
console.log(out);
