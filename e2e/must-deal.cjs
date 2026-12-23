/**
 * Browser check of the required cards (shared/mustDeal.ts), against a local backend with the development sign-in and
 * `vite` (docs/auth.md):
 *   CONVEX_AGENT_MODE=anonymous npx convex dev   ·   npx vite --port 5173   ·   node e2e/must-deal.cjs
 * The host marks cards in the lobby, a guest reads the requirement, and the game's list of roles repeats it.
 * Screenshots go to E2E_OUT (default: e2e/out/must-deal).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { run, view, tok, until, APP } = require('./lib.cjs');

const OUT = process.env.E2E_OUT || path.join(__dirname, 'out', 'must-deal');
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok || !detail ? '' : `  →  ${detail}`}`); if (!ok) failed++; };
async function open(browser, token, code, viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, ...extra });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.log('[pageerror]', String(e).slice(0, 300)); failed++; });
  await page.goto(APP + '/#/' + code);
  await page.waitForSelector('.lobby .setup, .table .seat');
  return page;
}

(async () => {
  const [ann, bo] = ['ann', 'bo'].map(tok);
  const { code } = await run('room.create', ann, undefined, { name: 'Ann', playtest: true });
  await run('room.join', bo, undefined, { code, name: 'Bo' });
  for (let i = 0; i < 3; i++) await run('room.addBot', ann, code);
  await run('setup.useRecommended', ann, code);
  const stored = async () => (await view(ann, code)).settings.mustDeal;
  const browser = await chromium.launch();
  const host = await open(browser, ann, code, { width: 1440, height: 1000 });
  const guest = await open(browser, bo, code, { width: 390, height: 844 }, { isMobile: true, hasTouch: true });
  const box = team => host.locator(`[data-must-deal="${team}"]`), chip = (team, name) => box(team).getByRole('button', { name, exact: true });

  check('nothing is required at first, and each team in the deck offers it', await stored() === undefined && await host.locator('[data-must-deal]').count() === 3);
  check('a guest sees nothing while nothing is required', await guest.locator('.must-deal').count() === 0);
  await chip('werewolf', 'Werewolf').click();
  await until(async () => (await stored())?.werewolf?.length === 1);
  await chip('pyre', 'Phoenix').click();
  await until(async () => (await stored())?.pyre?.length === 1);
  await chip('pyre', 'Lure').click();
  await until(async () => (await stored())?.pyre?.length === 2);
  check('marking cards sets the requirement, team by team', true);
  await host.locator('.must-chip[aria-pressed="true"]').nth(2).waitFor();
  check('the marks show', await host.locator('.must-chip[aria-pressed="true"]').count() === 3);
  await box('werewolf').scrollIntoViewIfNeeded();
  await host.locator('.setup-deck').screenshot({ path: path.join(OUT, '01-host.png') });
  await guest.locator('.must-deal').nth(1).waitFor();
  const said = (await guest.locator('.must-deal').allInnerTexts()).join(' | ');
  check('the guest reads it, with no controls', /At least one Werewolf is dealt to a player/.test(said) && /Phoenix, Lure|Lure, Phoenix/.test(said) && await guest.locator('.must-chip').count() === 0, said);
  await guest.locator('.must-deal').first().scrollIntoViewIfNeeded();
  await guest.screenshot({ path: path.join(OUT, '02-guest-phone.png') });
  check('nothing overflows the phone', await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await chip('pyre', 'Lure').click();
  await until(async () => (await stored())?.pyre?.length === 1);
  check('unmarking takes a card out of the set', (await stored()).pyre[0] === 'phoenix');

  // That the deal keeps to it is tests/must-deal.test.ts's business; here one game, to see it said in the game.
  await run('game.start', ann, code);
  await host.waitForSelector('.inplay');
  await host.waitForTimeout(6500);
  await host.keyboard.press('d');
  await host.locator('.inplay-sheet .must-deal').first().waitFor();
  check('the list of roles in play repeats the requirement', await host.locator('.inplay-sheet .must-deal').count() === 2);
  await host.locator('.inplay-sheet').screenshot({ path: path.join(OUT, '03-in-play.png') });
  await browser.close();
  console.log(failed ? `\n${failed} failed` : '\nall good');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
