/**
 * Shared pieces of the play-test harness. It drives a real server the way real clients do: table setup goes through
 * the app's `commands:run` mutation with browser-style tokens, and every player action goes through the MCP endpoint
 * with that player's own key. Nothing here reaches into the database or the engine.
 *
 * Seats are not Google accounts: each `token()` is a development user, which only a local backend with
 * AUTH_DEV_BYPASS=1 accepts (docs/auth.md, "Development without Google"). Elsewhere every call here is refused.
 */
import { ConvexHttpClient } from "convex/browser";
import { readFileSync } from "node:fs";
import { api } from "../convex/_generated/api";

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
/** One MCP tool call. Returns the tool's data, or throws its refusal. */
export async function tool<T = Record<string, unknown>>(key: string, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { status, body } = await rpc(key, "tools/call", { name, arguments: args });
  if (status !== 200 || body?.error) throw new Error(`MCP ${status}: ${JSON.stringify(body?.error ?? body)}`);
  if (body.result.isError) throw new Refusal(body.result.content[0].text);
  return body.result.structuredContent.data as T;
}
export class Refusal extends Error {}

/**
 * One table. `rules`: rule variants (shared/settings.ts) to set in the lobby, e.g. { "bloodPrice": false }.
 * `seed`: makes it a play-test table and fixes the deal's seed, so tables with the same seed (and the same players
 * and deck) get the same seating and cards whatever their rules. `playtest`: a play-test table without a seed.
 */
export interface TableConfig { label: string; players: string[]; deck: string[]; center: number; timers: { dusk: number; /** Ignored: the night has no turns any more (kept so older table specs still load). */ turn?: number; day: number; vote?: number }; rules?: Record<string, boolean | number | string>; seed?: number; playtest?: boolean }
export interface Table { code: string; config: TableConfig; seats: { name: string; token: string; key: string; host: boolean; id?: string }[] }

/** Opens a room, seats the players, sets the table up, and makes each player an MCP key. Does not start the game. */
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
  for (const s of seats) s.key = ((await run("connect.createKey", s.token, code, { permission: s.host ? "host" : "act", label: `play-test ${config.label}` })) as { key: string }).key;
  return { code, config, seats };
}
