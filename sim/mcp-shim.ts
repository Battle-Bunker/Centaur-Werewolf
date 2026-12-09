/**
 * A pass-through in front of the game's MCP server, used by arena.ts (unless --direct).
 *
 * Why: the server's `room_wait` is an HTTP action that sleeps in a loop for up to 25 s, and the local Convex backend
 * runs only about four HTTP actions at a time. With a table's worth of agents waiting, every other call (planning a
 * night move, chatting, voting, other people's traffic) queues behind them for many seconds.
 *
 * What it does: forwards every request unchanged (same body, same bearer key, same answers, same tool list), except a
 * `tools/call` of `room_wait`, which it answers itself by polling the server's own `room_view` with the caller's key
 * once a second until the parts of `version` its `until` mode watches differ (shared/commands.ts `versionKey`, the
 * server's own rule), and returns the same shape the server's `room_wait` returns. Arguments the
 * shim does not accept are forwarded, so the server's own refusal comes back. It holds no keys and keeps no state.
 *
 * Connection drops: a headless AI client drops an MCP server for good after an HTTP failure (a 503, a refused
 * connection). A Hush's cut answers the cut player with a bare 503 for the cut window, exactly as a real outage. So the
 * shim turns ANY upstream failure (non-2xx, or no answer) into an HTTP 200 carrying a retryable error: a tool-level
 * error result for `tools/call`, a JSON-RPC error for other methods, with one fixed wording that says only that the
 * game server could not be reached. A genuine outage and a cut produce the identical answer; nothing names a cause.
 *
 * Grants: every room tool needs a grant code for the room (docs/auth.md, "Assistants"). Given `grantFor`, the shim
 * holds each seat's grant (by the bearer key it comes with) and adds it to every room tool call that lacks one, and
 * takes the `grant` argument out of the tool list it hands on, so an arena agent sees and calls the tools exactly as it
 * did when a key was bound to one seat. Without `grantFor`, everything is forwarded as it is.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { mcpAccess, versionKey } from "../shared/commands";

const POLL_MS = 1000;
export const UNREACHABLE = "Network error: the game server could not be reached (your connection may have dropped). Nothing you sent in this call went through. Wait a few seconds and try again; keep calling room_wait or room_view until it answers.";
const unreachable = (id: unknown, method: string | undefined) => method === "tools/call"
  ? { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: UNREACHABLE }], isError: true } }
  : { jsonrpc: "2.0", id, error: { code: -32000, message: UNREACHABLE } };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export async function startShim(upstream: string, grantFor?: (bearer: string) => string | undefined): Promise<{ url: string; close: () => void; stats: { forwarded: number; waits: number } }> {
  const stats = { forwarded: 0, waits: 0 };
  const grantOf = (auth: string) => grantFor?.(auth.replace(/^Bearer\s+/i, "").trim());
  /** A room tool's arguments with the seat's grant added (when the shim holds one and the call names none). */
  const withGrant = (auth: string, name: unknown, args: Record<string, unknown>) => {
    const g = grantOf(auth);
    return g && args.grant === undefined && typeof name === "string" && mcpAccess(name)?.kind === "room" ? { ...args, grant: g } : args;
  };
  /** The tool list as a seat-bound agent should see it: no `grant` argument, no note about one. */
  const hideGrants = (list: any) => {
    for (const t of list?.result?.tools ?? []) {
      if (t.inputSchema?.properties?.grant) delete t.inputSchema.properties.grant;
      if (Array.isArray(t.inputSchema?.required)) { t.inputSchema.required = t.inputSchema.required.filter((r: string) => r !== "grant"); if (!t.inputSchema.required.length) delete t.inputSchema.required; }
      if (typeof t.description === "string") t.description = t.description.replace(/ \[Room tool: [^\]]*\]$/, "");
    }
    return list;
  };
  const forward = (req: IncomingMessage, body: string) => fetch(upstream, {
    method: req.method, body: req.method === "POST" ? body : undefined,
    headers: Object.fromEntries(["authorization", "content-type", "accept", "mcp-protocol-version", "x-api-key"].flatMap(h => (req.headers[h] ? [[h, String(req.headers[h])]] : []))),
  });
  const call = async (auth: string, name: string, args: Record<string, unknown>) => {
    const res = await fetch(upstream, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: auth }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: withGrant(auth, name, args) } }) });
    if (!res.ok) return "unreachable" as const;
    return ((await res.json()) as { result?: { isError?: boolean; structuredContent?: { notice: string; data: { version: string; phase: string; chatCount: number } } } }).result;
  };

  async function wait(auth: string, id: unknown, args: Record<string, unknown>) {
    const seconds = args.seconds ?? 20, version = args.version, until = (args.until ?? "any") as string;
    const ok = Object.keys(args).every(k => k === "seconds" || k === "version" || k === "until" || k === "grant") && Number.isInteger(seconds) && (seconds as number) >= 1 && (seconds as number) <= 25 && (version === undefined || typeof version === "string") && ["any", "phase", "chat", "turn"].includes(until);
    if (!ok) return null; // let the server refuse it in its own words
    stats.waits++;
    type View = { isError?: boolean; structuredContent?: { notice: string; data: { version: string; phase: string; chatCount: number } } } | undefined;
    const look = async (): Promise<View | "unreachable"> => { try { return await call(auth, "room_view", { compact: true, chatSince: 1e9, ...(args.grant !== undefined ? { grant: args.grant } : {}) }); } catch { return "unreachable"; } };
    const first = await look();
    if (first === "unreachable") return unreachable(id, "tools/call");
    if (!first || first.isError || !first.structuredContent) return { jsonrpc: "2.0", id, result: first ?? { content: [{ type: "text", text: "That room no longer exists." }], isError: true } };
    let now: View = first;
    const notice = first.structuredContent.notice, from = (version as string | undefined) ?? first.structuredContent.data.version;
    const same = () => !!now?.structuredContent && versionKey(now.structuredContent.data.version, until) === versionKey(from, until);
    for (const end = Date.now() + (seconds as number) * 1000; same() && Date.now() < end;) {
      await sleep(POLL_MS);
      const n = await look();
      if (n === "unreachable") return unreachable(id, "tools/call");
      now = n;
    }
    if (!now?.structuredContent) return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: "That room no longer exists." }], isError: true } };
    const v = now.structuredContent.data, changed = !same();
    const data = { changed, version: v.version, phase: v.phase, chatCount: v.chatCount, until, next: changed ? "Call room_view to see what changed (room_view { \"compact\": true, \"chatSince\": <your last chatCount> } for only what is new)." : "Nothing changed yet. Call room_wait again with this version." };
    return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: `${notice}\n${JSON.stringify(data)}` }], structuredContent: { untrusted: true, notice, data }, isError: false } };
  }

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    let body = Buffer.concat(chunks).toString();
    try {
      let rpc: any; try { rpc = JSON.parse(body); } catch { /* forwarded as is */ }
      const auth = String(req.headers.authorization ?? "");
      if (grantFor && rpc && !Array.isArray(rpc) && rpc.method === "tools/call" && rpc.params && grantOf(auth)) {
        rpc.params.arguments = withGrant(auth, rpc.params.name, rpc.params.arguments ?? {});
        body = JSON.stringify(rpc);
      }
      if (req.method === "POST" && auth && rpc && !Array.isArray(rpc) && rpc.method === "tools/call" && rpc.params?.name === "room_wait") {
        const answer = await wait(auth, rpc.id, rpc.params.arguments ?? {});
        if (answer) { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(answer)); return; }
      }
      stats.forwarded++;
      const rpcId = rpc && !Array.isArray(rpc) ? rpc.id : null, rpcMethod = rpc && !Array.isArray(rpc) ? rpc.method : undefined;
      const up = await forward(req, body).catch(() => null);
      // Any upstream failure on a JSON-RPC request becomes a retryable error the client keeps the server for.
      // (A notification has no id and expects no body: answer 202 as the server would.)
      if (req.method === "POST" && rpc && !Array.isArray(rpc) && (!up || !up.ok) && !(up && up.status === 401)) {
        if (rpcId === undefined) { res.writeHead(202); res.end(); return; }
        res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(unreachable(rpcId, rpcMethod))); return;
      }
      if (!up) { res.writeHead(502, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: "shim", message: "upstream unreachable" })); return; }
      const headers: Record<string, string> = {};
      for (const h of ["content-type", "www-authenticate", "allow"]) { const v = up.headers.get(h); if (v) headers[h] = v; }
      if (grantFor && up.ok && rpcMethod === "tools/list" && grantOf(auth)) { res.writeHead(up.status, headers); res.end(JSON.stringify(hideGrants(await up.json()))); return; }
      res.writeHead(up.status, headers); res.end(Buffer.from(await up.arrayBuffer()));
    } catch (e) { res.writeHead(502, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: "shim", message: String(e) })); }
  });
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp`, close: () => server.close(), stats };
}
