/**
 * Browser check of presets, against a running backend and dev server (`npx convex dev`, `npx vite`):
 * load a built-in, change the setup, save it, reload the page, load it into a new room, share it as text (with the
 * clipboard working and refusing), import it, delete it; then the same control at a phone's width, and a guest's view.
 *   node e2e/presets.cjs            (E2E_SHOTS=<dir> also writes screenshots there)
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const CONVEX = /VITE_CONVEX_URL=(.*)/.exec(fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8'))[1].trim();
const APP = process.env.E2E_APP || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS;

let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok || !detail ? '' : '  →  ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))}`); if (!ok) failed++; };
const tok = n => 'e2e-' + n + '-' + Math.random().toString(36).slice(2).padEnd(20, 'x');
async function call(kind, fn, args) {
  const r = await fetch(`${CONVEX}/api/${kind}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: fn, args, format: 'json' }) });
  const j = await r.json();
  if (j.status !== 'success') throw new Error(fn + ': ' + JSON.stringify(j.errorData ?? j.errorMessage));
  return j.value;
}
const run = (id, token, code, args = {}) => {
  // A development user has no account to take a name from: for room.create and room.join, `name` is sent as `devName`.
  const { name, ...rest } = args;
  const seating = (id === 'room.create' || id === 'room.join') && typeof name === 'string';
  return call('mutation', 'commands:run', { id, ...(token ? { token } : {}), ...(code ? { code } : {}), args: seating ? rest : args, ...(seating ? { devName: name } : {}) });
};
const view = (token, code) => call('query', 'rooms:view', { token, code });
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); };

async function open(browser, token, code, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport ?? { width: 1280, height: 860 }, deviceScaleFactor: 1, ...(opts.context ?? {}) });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.log('[pageerror]', String(e).slice(0, 300)); failed++; });
  page.on('console', m => { if (m.type() === 'error' && !/WebSocket|net::ERR|Failed to load resource/.test(m.text())) console.log('[console]', m.text().slice(0, 200)); });
  await page.goto(`${APP}/#/${code}`);
  await page.waitForSelector('.presets');
  return { ctx, page };
}
const status = page => page.locator('[data-preset-status]').innerText().then(t => t.replace(/\s+/g, ' ').trim());
const until = async (page, what, re) => { try { await page.waitForFunction(r => new RegExp(r.source, r.flags).test(document.querySelector('[data-preset-status]')?.textContent ?? ''), { source: re.source, flags: re.flags }, { timeout: 6000 }); return true; } catch { console.log(`      (${what}: status is "${await status(page)}")`); return false; } };
const options = page => page.locator('.preset-select option').allInnerTexts();
const noSideScroll = page => page.evaluate(() => document.scrollingElement.scrollWidth <= window.innerWidth + 1);

(async () => {
  const browser = await chromium.launch();
  const host = tok('host'), guest = tok('guest');
  const { code } = await run('room.create', host, undefined, { name: 'Ada' });
  await run('room.join', guest, undefined, { code, name: 'Bo' });
  for (let i = 0; i < 3; i++) await run('room.addBot', host, code);
  console.log(`room ${code}, 5 at the table`);

  console.log('\nthe lobby control');
  let { ctx, page } = await open(browser, host, code);
  check('starts as built by hand', /built by hand/.test(await status(page)), await status(page));
  check('the old "Use the recommended deck" button is gone from the deck section', (await page.locator('.setup [data-command="setup.useRecommended"]').count()) === 0);
  const opts = await options(page);
  check('the list offers the recommended setup first, then the four research decks', /^Recommended for 5 players: Two-Foal Pale Pyre$/.test(opts[1]) && ['Two-Foal Pale Pyre (5 players)', 'Pyre Six (6 players)', 'Shadow Court (7 players)', 'Pyre Eight (8 players)'].every(n => opts.includes(n)), opts);
  await page.selectOption('.preset-select', 'builtin:recommended');
  check('loading the recommended setup says where it came from', await until(page, 'recommended', /Preset: Two-Foal Pale Pyre.*built-in/i) && !/modified/.test(await status(page)));
  await shot(page, '1-loaded-builtin');

  // Change things by hand, through the app's own controls.
  await page.locator('.segmented[aria-label="Centre cards"] [role="radio"]').nth(1).click(); // 4 centre cards
  check('a change by hand marks it modified', await until(page, 'modified', /modified/));
  await page.locator('[aria-labelledby="rule-bloodPrice"]').click();
  await page.locator('input[aria-label^="Night noise"]').fill('35');
  await page.locator('input[aria-label^="Night noise"]').blur();
  await page.locator('[data-command="setup.addRole"][aria-label="Add a Centaur"]').click();
  await page.waitForFunction(() => /9/.test(document.querySelector('.meter-text b')?.textContent ?? ''));
  await page.locator('input[aria-label^="Day discussion"]').fill('450');
  await page.locator('input[aria-label^="Day discussion"]').blur();

  console.log('\nsave, reload, load into a new room');
  await page.click('.presets [data-command="preset.save"]');
  await page.fill('.preset-save input', 'Friday night');
  await shot(page, '2-save-form');
  await page.click('.preset-save button[type="submit"]');
  check('saved: the table names the preset, no longer modified', await until(page, 'saved', /Preset: Friday night/) && !/modified/.test(await status(page)));
  const before = (await view(host, code)).settings;
  check('what was saved is what the controls set', before.centerCount === 4 && before.rules.bloodPrice === false && before.rules.nightNoise === 35 && before.daySeconds === 450 && before.deck.length === 9, before);
  await page.reload();
  await page.waitForSelector('.presets');
  check('after a reload the status and the preset are still there', await until(page, 'reload', /Preset: Friday night/) && (await page.waitForFunction(() => [...document.querySelectorAll('.preset-select option')].some(o => o.textContent === 'Friday night'), null, { timeout: 6000 }).then(() => true, () => false)));

  const { code: code2 } = await run('room.create', host, undefined, { name: 'Ada' });
  await page.goto(`${APP}/#/${code2}`);
  await page.waitForFunction(c => document.body.textContent.includes(c), code2);
  await page.waitForSelector('.presets');
  check('a new room starts by hand', await until(page, 'new room', /built by hand/));
  await page.waitForFunction(() => [...document.querySelectorAll('.preset-select option')].some(o => o.textContent === 'Friday night'));
  const mineId = await page.locator('.preset-select option', { hasText: /^Friday night$/ }).getAttribute('value');
  await page.selectOption('.preset-select', mineId);
  check('loading it there says so', await until(page, 'load mine', /Preset: Friday night/) && !/built-in|modified/.test(await status(page)));
  const after = (await view(host, code2)).settings;
  check('the new room has the same deck (in order), centre, timers and rules', JSON.stringify(after) === JSON.stringify(before), { before, after });
  await shot(page, '3-loaded-in-new-room');

  console.log('\nshare and import');
  await page.click('.presets .section-head button');
  await page.waitForSelector('.presets-dialog');
  await page.locator('.preset-row[data-preset="Friday night"] button', { hasText: 'Share' }).click();
  await page.waitForFunction(() => document.querySelector('.preset-share textarea')?.value.startsWith('cwp.'));
  const shareCode = await page.inputValue('.preset-share textarea');
  await shot(page, '4-share');
  // The clipboard refuses (as an embedded or insecure page's does): the text is selected for a manual copy.
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } }); });
  await page.locator('.preset-share button', { hasText: 'Copy' }).click();
  await page.waitForFunction(() => /press Ctrl\+C/.test(document.querySelector('.preset-share [role="status"]')?.textContent ?? ''));
  const sel = await page.evaluate(() => { const t = document.querySelector('.preset-share textarea'); return { focused: document.activeElement === t, all: t.selectionStart === 0 && t.selectionEnd === t.value.length }; });
  check('when the clipboard refuses, the whole text is selected and the page says how to copy', sel.focused && sel.all, sel);
  await page.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => { window.__copied = t; return Promise.resolve(); } } }); });
  await page.locator('.preset-share button', { hasText: 'Copy' }).click();
  await page.waitForFunction(() => /Copied/.test(document.querySelector('.preset-share')?.textContent ?? ''));
  check('when it works, the code is on the clipboard', (await page.evaluate(() => window.__copied)) === shareCode);
  await page.locator('.preset-share [role="radio"]', { hasText: 'JSON' }).click();
  const json = JSON.parse(await page.inputValue('.preset-share textarea'));
  check('the JSON form is the same preset, readable', json.v === 1 && json.name === 'Friday night' && json.config.rules.nightNoise === 35 && json.config.centerCount === 4 && !('fixedDeal' in json.config), json);

  console.log('\ndelete, then import it back');
  const del = page.locator('.preset-row[data-preset="Friday night"] [data-command="preset.delete"]');
  await del.click();
  check('delete asks for a second click', /Click again to confirm/.test(await del.innerText()));
  await del.click();
  await page.waitForFunction(() => !document.querySelector('.preset-row[data-preset="Friday night"]'));
  check('deleted: gone from the list, and the room keeps its setup', JSON.stringify((await view(host, code2)).settings) === JSON.stringify(before));
  await page.fill('.preset-import textarea', 'this is not a preset');
  await page.click('.preset-import button[type="submit"]');
  await page.waitForSelector('.preset-bad');
  check('text that is not a preset is refused with a reason', /not a preset/.test(await page.innerText('.preset-bad')), await page.innerText('.preset-bad'));
  await page.fill('.preset-import textarea', shareCode);
  await page.click('.preset-import button[type="submit"]');
  await page.waitForSelector('.preset-ok');
  check('the shared code imports', /Added to your presets as “Friday night”/.test(await page.innerText('.preset-ok')) && (await page.locator('.preset-row[data-preset="Friday night"]').count()) === 1);
  // An old preset: a retired card, a rule that does not exist, a setting from the future.
  const old = JSON.stringify({ v: 1, name: 'From long ago', config: { deck: ['werewolf', 'sagittarius', 'sage', 'centaur', 'centaur', 'rustler', 'sentry', 'werewolf'], rules: { moonTax: true, nightNoise: 10 }, nightOrder: ['sage', ['werewolf', 'werewolf']] } });
  await page.fill('.preset-import textarea', old);
  await page.click('.preset-import button[type="submit"]');
  await page.waitForFunction(() => !!document.querySelector('.preset-row[data-preset="From long ago"]'));
  check('a preset with a custom night order says so in the list', /custom night order/i.test(await page.innerText('.preset-row[data-preset="From long ago"]')));
  await page.locator('.preset-row[data-preset="From long ago"] button', { hasText: 'Load' }).click();
  await page.waitForSelector('.presets-dialog .preset-dropped');
  const droppedText = await page.innerText('.presets-dialog .preset-dropped');
  check('loading it lists what was left out', /leaving out 3 things/.test(droppedText) && /sagittarius/.test(droppedText) && /moonTax/.test(droppedText) && /the night order \(/.test(droppedText), droppedText);
  await shot(page, '5-tolerant-load');
  await page.keyboard.press('Escape');
  check('…and the table took the rest', await until(page, 'old preset', /Preset: From long ago/) && (await view(host, code2)).settings.deck.length === 7);

  console.log('\nthe command palette');
  await page.keyboard.press('Control+k');
  await page.fill('#pal-in', 'load a preset');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => /Recommended: /.test(document.querySelector('.pal-list')?.textContent ?? ''));
  const rows = await page.locator('.pal-row .pal-row-label').allInnerTexts();
  check('"Load a preset" lists the built-in ones and mine', rows.some(r => /^Recommended: /.test(r)) && rows.includes('Shadow Court') && rows.includes('Friday night'), rows);
  await page.fill('#pal-in', 'Shadow');
  await page.keyboard.press('Enter');
  check('picking one loads it', await until(page, 'palette load', /Preset: Shadow Court.*built-in/i));
  await ctx.close();

  console.log('\na guest, and a phone');
  const g = await open(browser, guest, code, { viewport: { width: 390, height: 844 } });
  check('a guest sees where the setup came from, and no way to load', /Preset: Friday night/.test(await status(g.page)) && (await g.page.locator('.preset-select').count()) === 0 && (await g.page.locator('.presets [data-command="preset.save"]').isEnabled()));
  check('a guest cannot see the host\'s presets', (await call('query', 'presets:list', { code, token: guest })).mine.length === 0);
  await g.ctx.close();
  const ph = await open(browser, host, code, { viewport: { width: 390, height: 844 } });
  await ph.page.locator('.presets').scrollIntoViewIfNeeded();
  const box = await ph.page.locator('.presets').boundingBox();
  check('at a phone\'s width the control fits, with no sideways scroll', box && box.x >= 0 && box.x + box.width <= 391 && await noSideScroll(ph.page), box);
  await shot(ph.page, '6-phone-lobby');
  await ph.page.selectOption('.preset-select', 'builtin:pyre-eight');
  check('a deck for 8 loads at a table of 5, and the deck section says what to do', await until(ph.page, 'pyre eight', /Preset: Pyre Eight/) && (await ph.page.waitForFunction(() => /Take 3 out/.test(document.querySelector('.setup')?.textContent ?? ''), null, { timeout: 6000 }).then(() => true, () => false)));
  await ph.page.click('.presets [data-command="preset.save"]');
  await ph.page.fill('.preset-save input', 'Friday night');
  check('a name already in use offers to save over it', /Save over “Friday night”/.test(await ph.page.innerText('.preset-save button[type="submit"]')));
  await shot(ph.page, '7-phone-save-over');
  await ph.page.locator('.preset-save button', { hasText: 'Cancel' }).click();
  await ph.page.click('.presets .section-head button');
  await ph.page.waitForSelector('.presets-dialog');
  await ph.page.locator('.preset-row[data-preset="Friday night"] button', { hasText: 'Share' }).click();
  await ph.page.waitForFunction(() => document.querySelector('.preset-share textarea')?.value.startsWith('cwp.'));
  const dialogFits = await ph.page.evaluate(() => { const m = document.querySelector('.presets-dialog').getBoundingClientRect(); const wide = [...document.querySelectorAll('.presets-dialog *')].filter(e => e.getBoundingClientRect().right > window.innerWidth + 1).length; return { left: m.left, right: m.right, wide }; });
  check('the dialog fits a phone too', dialogFits.left >= 0 && dialogFits.right <= 391 && dialogFits.wide === 0 && await noSideScroll(ph.page), dialogFits);
  await shot(ph.page, '8-phone-dialog');
  await ph.ctx.close();

  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
