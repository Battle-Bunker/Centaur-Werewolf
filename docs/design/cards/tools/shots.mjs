// Screenshots of the role cards in the running app (docs/design/cards/shots/), in both site themes and at phone width.
// Needs the app running against a local backend:
//   CONVEX_AGENT_MODE=anonymous npx convex dev   and   npx vite --port 5173
//   node docs/design/cards/tools/shots.mjs [http://localhost:5173]
// It opens a play-test table with practice bots, fast timers and a deck from all three teams, then plays it through.
import { createRequire } from "node:module";
// The pre-installed global Playwright (require() honours NODE_PATH; a bare ESM import does not).
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] ?? "http://localhost:5173";
const OUT = new URL("../shots/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const setTheme = (page, t) => page.evaluate(t => { document.documentElement.dataset.theme = t; }, t);
const shot = async (page, name, full = false) => { await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}${name}.png`, fullPage: full }); console.log("shot", name); };
const cmd = (page, id) => page.locator(`[data-command="${id}"]`).first();

async function run(tag, viewport) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  await page.goto(BASE);
  await page.getByPlaceholder("What should the table call you?").fill("Avery");
  await page.getByLabel(/A play-test table/).check();
  await page.getByRole("button", { name: "Open a new table" }).click();
  await page.waitForSelector('[data-command="room.addBot"]');
  for (let i = 0; i < 4; i++) { await cmd(page, "room.addBot").click(); await page.waitForTimeout(250); }
  await cmd(page, "setup.useRecommended").click();
  await page.waitForTimeout(400);
  await page.locator(".deck-group.team-pyre summary").click();
  await page.waitForTimeout(200);
  for (const [take, add] of [["Centaur", "Phoenix"], ["Sentry", "Kindler"]]) {
    await page.getByRole("button", { name: `Take a ${take} out` }).first().click().catch(() => {});
    await page.waitForTimeout(200);
    await page.getByRole("button", { name: `Add a ${add}` }).first().click().catch(() => {});
    await page.waitForTimeout(200);
  }
  const timers = page.locator('input[aria-label$=", seconds"]');
  for (const [i, v] of [[0, "1"], [1, "1"], [2, "30"], [3, "5"]]) { await timers.nth(i).fill(v); await timers.nth(i).press("Enter"); await page.waitForTimeout(150); }
  await page.locator(".deck-group.team-loner summary").click({ timeout: 1500 }).catch(() => {}); // loners are extended: absent in the primary view
  await page.locator(".deck-builder").scrollIntoViewIfNeeded();
  await page.locator(".deck-group.team-werewolf").evaluate(el => el.scrollIntoView({ block: "start" }));
  await shot(page, `${tag}-deck-builder-day`);
  await setTheme(page, "night");
  await shot(page, `${tag}-deck-builder-night`);
  await page.locator(".deck-group.team-pyre").evaluate(el => el.scrollIntoView({ block: "start" }));
  await shot(page, `${tag}-deck-builder-night-2`);
  await setTheme(page, "day");
  await shot(page, `${tag}-deck-builder-day-2`);

  await page.locator(".deck-builder .library-toggle").click();
  await page.waitForTimeout(300);
  await page.locator(".deck-ext-head").first().evaluate(el => el.scrollIntoView({ block: "center" }));
  await shot(page, `${tag}-deck-builder-full-library`);
  await page.locator(".deck-builder .library-toggle").click();

  await page.locator(".deck-role-art").first().click();
  await page.waitForSelector(".rolebook");
  await shot(page, `${tag}-roles-gallery-day`);
  await page.locator(".rolebook .library-toggle").click();
  await page.waitForTimeout(300);
  await setTheme(page, "night");
  await shot(page, `${tag}-roles-gallery-night`);
  // every role: scroll the grid through
  const grid = page.locator(".rolebook-grid");
  const h = await grid.evaluate(el => el.scrollHeight);
  const step = await grid.evaluate(el => el.clientHeight);
  for (let y = step, k = 2; y < h && viewport.width > 600; y += step, k++) { await grid.evaluate((el, y) => el.scrollTo(0, y), y); await shot(page, `${tag}-roles-gallery-night-${k}`); }
  await setTheme(page, "day");
  await page.keyboard.press("Escape");

  await cmd(page, "game.start").click();
  await page.waitForSelector('[data-phase="night"]', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1200);
  await shot(page, `${tag}-table-night`);
  await page.waitForSelector('[data-phase="day"]', { timeout: 120000 });
  await page.waitForTimeout(2500);
  await shot(page, `${tag}-table-day`);
  const end = cmd(page, "day.endDiscussion");
  if (await end.count()) { await end.click(); await page.waitForTimeout(300); await end.click(); }
  await page.waitForSelector('[data-phase="ended"]', { timeout: 120000 });
  await page.waitForTimeout(6000);
  await shot(page, `${tag}-result-day`);
  await shot(page, `${tag}-result-day-full`, true);
  await setTheme(page, "night");
  await shot(page, `${tag}-result-night`);
  await browser.close();
}

await run("desktop", { width: 1440, height: 900 });
await run("phone", { width: 390, height: 844 });
