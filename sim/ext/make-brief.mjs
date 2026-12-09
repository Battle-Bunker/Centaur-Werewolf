// Writes the external-seat player brief: sim/arena-player.md with tool calls through cw.mjs. node sim/ext/make-brief.mjs <out.md>
import { readFileSync, writeFileSync } from "node:fs";
const cw = new URL("./cw.mjs", import.meta.url).pathname;
let s = readFileSync(new URL("../arena-player.md", import.meta.url), "utf8");
s = s.replace(/through the game's own tools \(their names start with `mcp__werewolf__`\)\. They are the only way you\ncan see or do anything\. Always call them by their full names: below they are written short, but `room_view` means\nyou call `mcp__werewolf__room_view`, `chat_send` means `mcp__werewolf__chat_send`, and so on\./,
  "through the game's own tools. They are the only way you can see or do anything. You call a tool by running ONE shell\ncommand: `node " + cw + " <SEAT_FILE> <tool> '<json arguments>'` (for example `node " + cw + " <SEAT_FILE> room_wait '{\"version\":\"...\"}'`;\nleave the JSON out for no arguments). `<SEAT_FILE>` is the path in your first message. `node " + cw + " <SEAT_FILE> --tools`\nlists the tools and their arguments. Run nothing else, and read no file other than this brief.");
s = s.replace(/by calling\n`StructuredOutput`\. Never call `StructuredOutput`/, "with the `debrief` tool\n(`... debrief '<json object>'`). Never call `debrief`");
s = s.replace(/## Your debrief \(the StructuredOutput fields\)/, "## Your debrief (the fields of the `debrief` JSON object)");
s = s.replace(/StructuredOutput/g, "debrief");
writeFileSync(process.argv[2], s);
