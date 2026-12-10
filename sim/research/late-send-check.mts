/**
 * CR-20: can a message typed while a seat is unreachable (a Hush's cut, or a real drop the page has not noticed yet)
 * arrive later? The app's Convex client queues a mutation while its socket is stalled and resends it after a reconnect,
 * so a message can reach the server long after it was typed. This drives a play-test table with a websocket client
 * (the app's transport) through a TCP proxy that can stall the link, and checks:
 *   1. a message sent during a cut, with the link up, is refused and never appears;
 *   2. a message sent during a cut while the link is stalled, the stall clearing after the cut ends, never appears
 *      (the Hush leak);
 *   3. a message held by a stalled link for longer than the app's send deadline (it has already said "Not sent")
 *      never appears, even when the old client is not replaced;
 *   4. a message delayed a moment by the link (well inside the deadline) still goes through.
 *   npx tsx sim/research/late-send-check.mts        (local backend with AUTH_DEV_BYPASS=1)
 */
import { ConvexClient } from "convex/browser";
import net from "node:net";
import { api } from "../../convex/_generated/api";
import { CONVEX_URL, run, setupTable, tool, view } from "../lib";

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
let failed = 0;
const ok = (n: string, x: boolean, d = "") => { console.log(`${x ? "ok  " : "FAIL"} ${n}${x ? "" : "  " + d}`); if (!x) failed++; };

/** A TCP proxy whose link can be stalled: while stalled, bytes in both directions are held (as TCP holds them on a dead route) and flushed on resume. */
function stallProxy(target: URL) {
  let stalled = false;
  const pipes: { flush(): void }[] = [];
  const server = net.createServer(client => {
    const upstream = net.connect(Number(target.port), target.hostname);
    const held: [net.Socket, Buffer][] = [];
    const pass = (to: net.Socket) => (b: Buffer) => { if (stalled) held.push([to, b]); else to.write(b); };
    client.on("data", pass(upstream)); upstream.on("data", pass(client));
    client.on("error", () => upstream.destroy()); upstream.on("error", () => client.destroy());
    client.on("close", () => upstream.destroy()); upstream.on("close", () => client.destroy());
    pipes.push({ flush: () => { for (const [to, b] of held.splice(0)) if (!to.destroyed) to.write(b); } });
  });
  return new Promise<{ url: string; stall(): void; resume(): void; close(): void }>(res => server.listen(0, "127.0.0.1", () => {
    const port = (server.address() as net.AddressInfo).port;
    res({ url: `http://127.0.0.1:${port}`, stall: () => { stalled = true; }, resume: () => { stalled = false; for (const p of pipes) p.flush(); }, close: () => server.close() });
  }));
}

const deck = ["hush", "werewolf", "sage", "centaur", "rustler", "sentry"];
const CUT_S = 15;
const t = await setupTable({ label: "late-send", deck, center: 3, players: ["A", "B", "C"], timers: { dusk: 1, turn: 1, day: 300, vote: 10 }, rules: { cutSeconds: CUT_S }, playtest: true });
await run("setup.fixDeal", t.seats[0].token, t.code, { seats: t.seats.map(s => s.id), cards: deck, nightSeed: 1 });
await run("game.start", t.seats[0].token, t.code);
const [a, b] = t.seats;
for (let i = 0; i < 40 && (await view(t.code, a.token))!.phase !== "day"; i++) await sleep(1000);
const texts = async () => ((await view(t.code, a.token)) as any).messages.map((m: any) => m.text) as string[];

const proxy = await stallProxy(new URL(CONVEX_URL));
const clients: ConvexClient[] = [];
const fresh = () => { const c = new ConvexClient(proxy.url, { logger: false, unsavedChangesWarning: false }); clients.push(c); return c; };
/** As the page sends a command: through the websocket client, with the page's own send stamp. */
const send = (c: ConvexClient, text: string, sentAt?: number) =>
  c.mutation(api.commands.run, { id: "chat.send", token: b.token, code: t.code, args: { text }, ...(sentAt !== undefined ? { sentAt } : {}) } as any).then(() => "accepted", (e: any) => `refused: ${e?.data ?? e?.message}`);
const stamp = () => (process.env.NOSTAMP ? undefined : Date.now()); // same machine as the backend: the page's serverNow() is exact here

// 4 first (no cut yet): a short stall inside the deadline still delivers.
{
  const c = fresh(); await send(c, "warm-up", stamp());
  proxy.stall(); const p = send(c, "short stall", stamp()); await sleep(2000); proxy.resume();
  const r = await p;
  ok("4. a message held 2 s by the link still goes through", r === "accepted" && (await texts()).includes("short stall"), r);
}

// 1. cut with the link up.
await tool(a.key, "day_cutLine", { seat: 1 });
const cutAt = Date.now();
{
  const c = fresh(); const r = await send(c, "during cut, link up", stamp());
  ok("1. during the cut (link up) the message is refused as unreachable", r.startsWith("refused: UNREACHABLE"), r);
}
// 2. typed during the cut while the link is stalled; the link clears after the cut ends.
{
  const c = fresh(); await sleep(500);
  proxy.stall();
  await sleep(Math.max(0, cutAt + (CUT_S - 4) * 1000 - Date.now()));
  const typedAt = Date.now();
  const p = send(c, "typed during cut, stalled link", stamp());
  await sleep(Math.max(0, cutAt + CUT_S * 1000 + 1500 - Date.now()));
  proxy.resume();
  const r = await p;
  const leaked = (await texts()).includes("typed during cut, stalled link");
  ok(`2. a message typed during the cut (${Math.round((typedAt - cutAt) / 1000)} s in) and held by the link past its end never appears`, !leaked, `${r}; leaked=${leaked}`);
}
// 3. a long stall (past the 10 s send deadline), old client never replaced.
{
  const c = fresh(); await send(c, "warm-up 2", stamp());
  proxy.stall(); const p = send(c, "held past the deadline", stamp()); await sleep(12_000); proxy.resume();
  const r = await p;
  const leaked = (await texts()).includes("held past the deadline");
  ok("3. a message held 12 s by the link (past the page's 'Not sent') never appears", !leaked, `${r}; leaked=${leaked}`);
}

for (const c of clients) await c.close();
proxy.close();
await run("game.abandon", a.token, t.code).catch(() => {});
console.log(failed ? `${failed} FAILED` : "all late-send checks passed");
process.exit(failed ? 1 : 0);
