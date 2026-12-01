// The contact sheet of every card at every tier (docs/design/cards/contact-sheet-*.png), from the dev server's
// /#card-sheet page. Run the dev server (npx vite --port 5173), then: node docs/design/cards/tools/sheet.mjs
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const BASE = process.argv[2] ?? "http://localhost:5173";
const OUT = new URL("../", import.meta.url).pathname;
const browser = await chromium.launch();
for (const theme of ["day", "night"]) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  await page.goto(`${BASE}/#card-sheet${theme === "night" ? "&night" : ""}`);
  await page.waitForSelector(".card-sheet .rcard");
  await page.addStyleTag({ content: "html, body, #root { height: auto !important; overflow: visible !important; }" });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}contact-sheet-${theme}.png`, fullPage: true });
  console.log("sheet", theme);
}
await browser.close();
