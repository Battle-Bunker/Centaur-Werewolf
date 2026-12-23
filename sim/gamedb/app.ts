/**
 * The app's games on disk: `pull` copies the tables that record them out of the live deployment, page by page and
 * reading only, into $APP_GAMES (/mnt/project-files/app-games). Rows already copied are kept, whatever becomes of the
 * deployment. Needs the dev deploy key, CONVEX_DEV_DEPLOY_KEY.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ConvexHttpClient } from "convex/browser";
import type { appGames } from "./load.ts";

const HOME = process.env.APP_GAMES ?? "/mnt/project-files/app-games";
const URL = process.env.CONVEX_DEV_URL ?? "https://dashing-clam-318.ap-southeast-2.convex.cloud";
const TABLES = ["gameLog", "roundResults", "messages", "aiTurns", "rooms"];
/** Tables whose rows change after they are written: read whole each time. The others only grow. */
const CHANGING = new Set(["aiTurns", "rooms"]);
type Row = Record<string, any>;

const rowsIn = (file: string): Row[] => (existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean).map(l => JSON.parse(l)) : []);

export async function pull() {
  const key = process.env.CONVEX_DEV_DEPLOY_KEY;
  if (!key) throw new Error("sync --app needs CONVEX_DEV_DEPLOY_KEY.");
  // Node's fetch uses a proxy only when told so at its start.
  if (process.env.HTTPS_PROXY && !process.env.NODE_USE_ENV_PROXY) process.exit(spawnSync(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1", NODE_NO_WARNINGS: "1" } }).status ?? 1);
  const client = new ConvexHttpClient(URL) as any;
  client.setAdminAuth(key);
  mkdirSync(HOME, { recursive: true });
  for (const table of TABLES) {
    const file = join(HOME, `${table}.jsonl`), rows = new Map(rowsIn(file).map(r => [r._id, r])), had = rows.size;
    for (let cursor: string | null = null, done = false; !done; ) {
      const page: { page: Row[]; isDone: boolean; continueCursor: string } = await client.query("_system/cli/tableData", { table, order: "desc", paginationOpts: { numItems: 100, cursor } });
      const known = page.page.some(r => rows.has(r._id));
      for (const r of page.page) { delete r.ai?.runnerKeyHash; rows.set(r._id, r); }
      // Newest first: where rows never change, the first one already copied ends it.
      done = page.isDone || (known && !CHANGING.has(table)); cursor = page.continueCursor;
    }
    if (rows.size > had || CHANGING.has(table)) { writeFileSync(`${file}.part`, [...rows.values()].sort((a, b) => a._creationTime - b._creationTime).map(r => JSON.stringify(r)).join("\n") + "\n"); renameSync(`${file}.part`, file); }
    console.log(`${table}: ${rows.size - had} new, ${rows.size} kept.`);
  }
}

/** What was copied, with the games recovered from before the log (folders `recovered-*`). */
export function exported(): Parameters<typeof appGames> {
  const old = existsSync(HOME) ? readdirSync(HOME).filter(d => d.startsWith("recovered-")).flatMap(d => rowsIn(join(HOME, d, "gameLog.jsonl"))) : [];
  const [log, rounds, said, rooms] = ["gameLog", "roundResults", "messages", "rooms"].map(t => rowsIn(join(HOME, `${t}.jsonl`)));
  return [[...old, ...log], rounds, said, Object.fromEntries(rooms.map(r => [r._id, r.code]))] as never;
}
