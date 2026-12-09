/**
 * A minimal MCP client for the command line: one tool call per run, over the real MCP endpoint.
 *   npx tsx sim/mcp.ts <key> <tool> ['<json arguments>']
 *   npx tsx sim/mcp.ts <key> --tools          list the tools this key may use
 * A room tool needs a grant code for the room: set GRANT=<code> (sim/lib.ts `connectSeat` makes one), or pass "grant".
 */
import { Refusal, rpc, tool } from "./lib";
import { mcpAccess } from "../shared/commands";

const [key, name, json] = process.argv.slice(2);
if (!key || !name) { console.error("usage: tsx sim/mcp.ts <key> <tool> ['<json arguments>']"); process.exit(2); }
if (name === "--tools") {
  const { body } = await rpc(key, "tools/list");
  for (const t of body.result.tools) console.log(`${t.name}\n    ${t.description}\n    arguments: ${JSON.stringify(t.inputSchema.properties ?? {})}`);
} else {
  const args = json ? JSON.parse(json) : {};
  if (process.env.GRANT && args.grant === undefined && mcpAccess(name)?.kind === "room") args.grant = process.env.GRANT;
  try { console.log(JSON.stringify(await tool(key, name, args), null, 1)); }
  catch (e) { if (e instanceof Refusal) { console.log(`REFUSED: ${e.message}`); } else throw e; }
}
