/**
 * Browser check of the Day Mare's question (day.compare): the panel before and after, the journal line, and that no one
 * else is told. Against a local backend and `vite`: see e2e/powers.cjs. Screenshots go to E2E_OUT (default e2e/out/day-mare).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { run, view, tok, until, APP } = require('./lib.cjs');
const OUT = process.env.E2E_OUT || path.join(__dirname, 'out', 'day-mare');
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok || !detail ? '' : `  →  ${JSON.stringify(detail)}`}`); if (!ok) failed++; };
async function open(browser, token, code) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.log('[pageerror]', String(e).slice(0, 300)); failed++; });
  await page.goto(APP + '/#/' + code);
  return page;
}
(async () => {
  const names = ['Ann', 'Bo', 'Cy', 'Di'], [ann, bo, cy, di] = names.map(tok);
  const { code } = await run('room.create', ann, undefined, { name: 'Ann', playtest: true });
  for (const [t, name] of [[bo, 'Bo'], [cy, 'Cy'], [di, 'Di']]) await run('room.join', t, undefined, { code, name });
  const DECK = ['daymare', 'werewolf', 'sage', 'centaur', 'sentry', 'rustler', 'werewolf'];
  for (const role of (await view(ann, code)).settings.deck) await run('setup.removeRole', ann, code, { role });
  for (const role of DECK) await run('setup.addRole', ann, code, { role });
  const ids = (await view(ann, code)).players;
  await run('setup.fixDeal', ann, code, { seats: names.map(n => ids.find(p => p.name === n).id), cards: DECK, nightSeed: 7 });
  const browser = await chromium.launch();
  const mare = await open(browser, ann, code), other = await open(browser, bo, code);
  await run('game.start', ann, code);
  for (const t of [ann, bo, cy, di]) await run('night.ready', t, code, { ready: true });
  await until(async () => (await view(ann, code)).phase === 'day', 10000);
  await mare.waitForTimeout(3500);
  const panel = mare.locator('.power-card');
  check('the Day Mare is offered the question', /same team/.test(await panel.innerText().catch(() => '')));
  check('nobody else is', await other.locator('.power-card').count() === 0);
  const button = panel.getByRole('button', { name: 'Compare them' });
  check('it waits for two players to be chosen', await button.isDisabled());
  const [first, second] = [panel.locator('select').nth(0), panel.locator('select').nth(1)];
  await first.selectOption('1');
  check('the second list leaves out the first player and the Day Mare', !/Bo|Ann/.test(await second.innerText()), await second.innerText());
  await second.selectOption('2');
  await mare.screenshot({ path: path.join(OUT, '01-before.png') });
  await button.click();
  await mare.waitForTimeout(400);
  const asked = async () => (await view(ann, code)).game.mine.journal.find(e => e.ev.kind === 'compare');
  if (!(await asked())) { await mare.screenshot({ path: path.join(OUT, '01b-confirm.png') }); await panel.getByRole('button').last().click(); await mare.waitForTimeout(600); }
  const e = await asked();
  check('a Werewolf and a Sage are on different teams', e?.ev.same === false, e);
  check('the power is gone', await panel.count() === 0);
  const text = await mare.locator('body').innerText();
  check('the answer is on the page', /compared .*Bo.*Cy.*different teams/.test(text));
  await mare.screenshot({ path: path.join(OUT, '02-after.png') });
  check('Bo is told nothing', !/compared|Day Mare used/.test(await other.locator('body').innerText()));
  await browser.close();
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
