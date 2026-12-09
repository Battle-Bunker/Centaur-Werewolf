/**
 * Shared pieces of the play-test harness. It drives a real server the way real clients do: table setup goes through
 * the app's `commands:run` mutation with browser-style tokens, and every player action goes through the MCP endpoint
 * with that player's own key. Nothing here reaches into the database or the engine.
 *
 * A key connects an assistant to an ACCOUNT; acting at a table takes a grant for that room (docs/auth.md,
 * "Assistants"). `connectSeat` does what a person and their assistant do: makes the key, asks for a grant over MCP,
 * approves it as the person, and collects the code. `tool()` then passes each key's grant code to every room tool, so
 * scripts call tools exactly as before.
 *
 * Seats are not Google accounts: each `token()` is a development user, which only a local backend with
 * AUTH_DEV_BYPASS=1 accepts (docs/auth.md, "Development without Google"). Elsewhere every call here is refused.
 */
import { ConvexHttpClient } from "convex/browser";
import { readFileSync } from "node:fs";
import { api } from "../convex/_generated/api";
import { mcpAccess } from "../shared/commands";

const env = Object.fromEntries(readFileSync(new URL("../.env.local", import.meta.url), "utf8").split("\n").filter(l => l.includes("=") && !l.startsWith("#")).map(l => l.split("=").map(s => s.trim()) as [string, string]));
export const CONVEX_URL = process.env.CONVEX_URL ?? env.VITE_CONVEX_URL;
export const SITE_URL = process.env.CONVEX_SITE_URL ?? env.VITE_CONVEX_SITE_URL;
export const MCP_URL = `${SITE_URL}/mcp`;

const convex = new ConvexHttpClient(CONVEX_URL);
export const token = () => crypto.randomUUID() + crypto.randomUUID();
/**
 * One app command, as the browser sends it. A person's name comes from their account, so `room.create` and `room.join`
 * take none; a development user has no account, so the `name` passed here for those two is sent as `devName`, which
 * names the development user (convex/identity.ts).
 */
export const run = (id: string, tok: string, code: string | undefined, args: Record<string, unknown> = {}) => {
  const { name, ...rest } = args;
  const seating = (id === "room.create" || id === "room.join") && typeof name === "string";
  return convex.mutation(api.commands.run, { id, token: tok, code, args: seating ? rest : args, ...(seating ? { devName: name } : {}) }) as Promise<Record<string, unknown> | null>;
};
export const view = (code: string, tok: string) => convex.query(api.rooms.view, { code, token: tok });

let rpcId = 1;
export async function rpc(key: string | null, method: string, params: Record<string, unknown> = {}) {
  const res = await fetch(MCP_URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: rpcId++, method, params }) });
  return { status: res.status, headers: res.headers, body: res.status === 202 ? null : await res.json().catch(() => null) };
}
/** The grant code each key got from `connectSeat`, passed to every room tool called with that key. */
const GRANTS = new Map<string, string>();
export const grantOf = (key: string) => GRANTS.get(key);
/** One MCP tool call. Returns the tool's data, or throws its refusal. A room tool gets the key's grant code unless `args` names one. */
export async function tool<T = Record<string, unknown>>(key: string, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const grant = GRANTS.get(key);
  if (grant && args.grant === undefined && mcpAccess(name)?.kind === "room") args = { ...args, grant };
  const { status, body } = await rpc(key, "tools/call", { name, arguments: args });
  if (status !== 200 || body?.error) throw new Error(`MCP ${status}: ${JSON.stringify(body?.error ?? body)}`);
  if (body.result.isError) throw new Refusal(body.result.content[0].text);
  return body.result.structuredContent.data as T;
}
export class Refusal extends Error {}

/** The room permissions of the seat-bound permission levels the harness used before grants. */
export const PERMISSIONS = { read: ["view"], act: ["view", "play", "chat"], host: ["view", "play", "chat", "host"] } as const;
/**
 * Connects an assistant to development user `tok`'s account and grants it `code` with `permissions`, as a person and
 * their assistant do: a key (connect.createKey), grant_request over MCP, grant.approve as the person, grant_await.
 * Returns the key, which `tool()` then uses with the grant's code. `hours`: how long the grant lasts (1, 8, 24 or 168).
 */
export async function connectSeat(tok: string, code: string, permissions: readonly string[] | keyof typeof PERMISSIONS, label: string, hours = 24): Promise<{ key: string; grant: string }> {
  const perms = typeof permissions === "string" ? PERMISSIONS[permissions] : permissions;
  const { key } = (await run("connect.createKey", tok, undefined, { scopes: ["grants:request", "rooms:list", "presets:read"], label: label.slice(0, 40) })) as { key: string };
  const asked = await tool<{ request: string }>(key, "grant_request", { room: code, permissions: perms });
  await run("grant.approve", tok, code, { request: asked.request, permissions: perms, hours });
  const got = await tool<{ status: string; grant?: string }>(key, "grant_await", { request: asked.request, seconds: 1 });
  if (got.status !== "granted" || !got.grant) throw new Error(`grant for ${code} not issued: ${got.status}`);
  GRANTS.set(key, got.grant);
  return { key, grant: got.grant };
}

/**
 * One table. `rules`: rule variants (shared/settings.ts) to set in the lobby, e.g. { "bloodPrice": false }.
 * `seed`: makes it a play-test table and fixes the deal's seed, so tables with the same seed (and the same players
 * and deck) get the same seating and cards whatever their rules. `playtest`: a play-test table without a seed.
 */
export interface TableConfig { label: string; players: string[]; deck: string[]; center: number; timers: { dusk: number; /** Ignored: the night has no turns any more (kept so older table specs still load). */ turn?: number; day: number; vote?: number }; rules?: Record<string, boolean | number | string>; seed?: number; playtest?: boolean }
export interface Table { code: string; config: TableConfig; seats: { name: string; token: string; key: string; grant?: string; host: boolean; id?: string }[] }

/** Opens a room, seats the players, sets the table up, and connects each player an assistant granted the room. Does not start the game. */
export async function setupTable(config: TableConfig): Promise<Table> {
  const [hostName, ...others] = config.players;
  const hostToken = token();
  const playtest = config.playtest || config.seed !== undefined;
  const { code } = (await run("room.create", hostToken, undefined, { name: hostName, ...(playtest ? { playtest: true } : {}) })) as { code: string };
  const seats: Table["seats"] = [{ name: hostName, token: hostToken, key: "", host: true }];
  for (const name of others) { const t = token(); await run("room.join", t, undefined, { code, name }); seats.push({ name, token: t, key: "", host: false }); }
  await run("setup.setCenter", hostToken, code, { count: config.center });
  const current = (await view(code, hostToken))!.settings.deck;
  for (const role of current) await run("setup.removeRole", hostToken, code, { role });
  for (const role of config.deck) await run("setup.addRole", hostToken, code, { role });
  for (const [timer, seconds] of Object.entries(config.timers)) if (timer !== "turn") await run("setup.setTimer", hostToken, code, { timer, seconds });
  for (const [rule, value] of Object.entries(config.rules ?? {})) await run("setup.setRule", hostToken, code, { rule, value });
  if (config.seed !== undefined) await run("setup.fixDeal", hostToken, code, { seed: config.seed });
  const ids = (await view(code, hostToken))!.players as { id: string; name: string }[];
  for (const s of seats) s.id = ids.find(p => p.name === s.name)?.id;
  for (const s of seats) Object.assign(s, await connectSeat(s.token, code, s.host ? "host" : "act", `play-test ${config.label}`, 168));
  return { code, config, seats };
}
