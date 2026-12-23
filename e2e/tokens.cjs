/**
 * Browser check of the suspicion tokens and the wider Tracker. Against a local backend and `vite` (docs/architecture.md):
 *   CONVEX_AGENT_MODE=anonymous npx convex dev   ·   npx vite --port 5173   ·   node e2e/tokens.cjs
 * A fixed table of four: Ann (host) Tracker, Bo Foal, Cy Pickpocket, Di Spooker; centre Werewolf, Sage, Rustler.
 * The only scout dealt to a player is Bo's Foal, so Ann's trail names Bo and the Foal, pinned on Bo's seat.
 * In the day Ann puts a Werewolf token on Cy from the seat's tag, then a team token from the palette; only Ann's view
 * carries them; she marks the centre cards the same way; they can be taken off; a phone shows the same. Screenshots go to E2E_OUT (default: e2e/out/tokens).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { run, view, tok, until, APP } = require('./lib.cjs');

const OUT = process.env.E2E_OUT || path.join(__dirname, 'out', 'tokens');
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok || !detail ? '' : `  →  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`); if (!ok) failed++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });

async function open(browser, token, code, viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, ...extra });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => { console.log('[pageerror]', String(e).slice(0, 300)); failed++; });
  await page.goto(APP + '/#/' + code);
  return page;
}
const seatOf = (page, name) => page.locator('.seat').filter({ has: page.locator('.seat-name', { hasText: new RegExp(`^${name}$`) }) });

(async () => {
  const [ann, bo, cy, di] = ['ann', 'bo', 'cy', 'di'].map(tok);
  const { code } = await run('room.create', ann, undefined, { name: 'Ann', playtest: true });
  for (const [t, name] of [[bo, 'Bo'], [cy, 'Cy'], [di, 'Di']]) await run('room.join', t, undefined, { code, name });
  const DECK = ['tracker', 'centaur', 'pickpocket', 'spooker', 'werewolf', 'sage', 'rustler'];
  for (const role of (await view(ann, code)).settings.deck) await run('setup.removeRole', ann, code, { role });
  for (const role of DECK) await run('setup.addRole', ann, code, { role });
  await run('setup.setTimer', ann, code, { timer: 'day', seconds: 600 }).catch(() => {});
  const ids = (await view(ann, code)).players;
  await run('setup.fixDeal', ann, code, { seats: ['Ann', 'Bo', 'Cy', 'Di'].map(n => ids.find(p => p.name === n).id), cards: DECK, nightSeed: 3 });
  console.log(`room ${code}`);

  const browser = await chromium.launch();
  const host = await open(browser, ann, code, { width: 1280, height: 860 });
  await run('game.start', ann, code);
  await host.waitForSelector('.plan');
  await host.waitForTimeout(2600); // the "Night falls" curtain

  console.log('\nat night');
  const nightTokens = await host.locator('.seat .seat-tokens.is-button').count();
  check('every seat offers a token button at night', nightTokens === 4, nightTokens);
  await seatOf(host, 'Di').locator('.seat-tokens').click();
  await host.waitForSelector('.token-menu');
  const options = await host.locator('.token-menu .token-option').allInnerTexts();
  check('the menu offers the deck\'s roles, then its teams', same(options.map(s => s.trim()), ['Tracker', 'Foal', 'Pickpocket', 'Spooker', 'Werewolf', 'Sage', 'Rustler', 'Werewolf team', 'Centaur team']), options);
  await host.locator('.token-menu .token-option', { hasText: /^Spooker$/ }).click();
  await until(async () => same((await view(ann, code)).game.mine.suspicions, { 3: ['spooker'] }), 5000);
  check('a token placed at night is stored for Ann', same((await view(ann, code)).game.mine.suspicions, { 3: ['spooker'] }), (await view(ann, code)).game.mine.suspicions);
  await shot(host, '01-night-menu');
  await host.keyboard.press('Escape');
  check('Escape closes the menu', await host.waitForSelector('.token-menu', { state: 'detached', timeout: 3000 }).then(() => true, () => false));

  for (const t of [ann, bo, cy, di]) await run('night.ready', t, code, { ready: true });
  await until(async () => (await view(ann, code)).phase === 'day', 10000);
  await host.waitForTimeout(2500);

  console.log('\nthe Tracker');
  const trail = (await view(ann, code)).game.mine.journal.find(e => e.ev.kind === 'seats' && e.ev.label === 'A scout');
  check('the Tracker\'s trail names Bo and the Foal', !!trail && same(trail.ev.seats, [1]) && same(trail.ev.roles, ['centaur']), trail?.ev);
  const boPins = await seatOf(host, 'Bo').locator('.pin').allInnerTexts();
  check('Bo\'s seat carries the pin "Dealt Foal"', boPins.some(p => /Dealt Foal/.test(p)), boPins);

  console.log('\nin the day');
  await seatOf(host, 'Cy').locator('.seat-tokens').click();
  await host.locator('.token-menu .token-option', { hasText: /^Werewolf$/ }).click();
  await until(async () => same((await view(ann, code)).game.mine.suspicions['2'], ['werewolf']), 5000);
  await host.waitForTimeout(400);
  check('Cy\'s seat shows Ann\'s Werewolf token', (await seatOf(host, 'Cy').locator('.seat-tokens .token-chip').count()) === 1);
  await shot(host, '02-day-menu');
  await host.keyboard.press('Escape');
  await host.waitForTimeout(300);
  await shot(host, '03-day-table');

  // The palette: a team token on Cy too.
  await host.keyboard.press('Control+k');
  await host.waitForSelector('#pal-in');
  await host.fill('#pal-in', 'suspicion token');
  await host.waitForTimeout(200);
  await host.keyboard.press('Enter');
  await host.waitForTimeout(250);
  await host.fill('#pal-in', 'Cy');
  await host.waitForTimeout(200);
  await host.keyboard.press('Enter');
  await host.waitForTimeout(250);
  await host.fill('#pal-in', 'Werewolf team');
  await host.waitForTimeout(200);
  await shot(host, '04-palette');
  await host.keyboard.press('Enter');
  await until(async () => same((await view(ann, code)).game.mine.suspicions['2'], ['werewolf', 'team:werewolf']), 5000);
  check('the palette adds a team token beside it', same((await view(ann, code)).game.mine.suspicions['2'], ['werewolf', 'team:werewolf']), (await view(ann, code)).game.mine.suspicions);

  console.log('\non the centre cards');
  const centreCard = (page, i) => page.locator('.centre-card').nth(i);
  check('every centre card offers a token button', (await host.locator('.centre-card .seat-tokens.is-button').count()) === 3);
  await centreCard(host, 0).locator('.centre-card-face').click({ position: { x: 20, y: 40 } });
  await host.waitForSelector('.token-menu');
  check('clicking a centre card opens its menu', /Centre 1/.test(await host.locator('.token-menu-head').innerText()));
  for (const name of [/^Sage$/, /^Rustler$/, /^Centaur team$/]) { await host.locator('.token-menu .token-option', { hasText: name }).click(); await host.waitForTimeout(250); }
  await until(async () => (await view(ann, code)).game.mine.suspicions.c0?.length === 3, 5000);
  check('three tokens are stored on Centre 1, apart from seat 0', same((await view(ann, code)).game.mine.suspicions, { 2: ['werewolf', 'team:werewolf'], 3: ['spooker'], c0: ['sage', 'rustler', 'team:centaur'] }), (await view(ann, code)).game.mine.suspicions);
  await host.waitForTimeout(300);
  await shot(host, '06-centre-menu');
  await centreCard(host, 1).locator('.seat-tokens').click();
  await host.waitForTimeout(200);
  check('another card\'s button moves the menu there', /Centre 2/.test(await host.locator('.token-menu-head').innerText()));
  await centreCard(host, 1).locator('.seat-tokens').click();
  check('the same button closes it', await host.waitForSelector('.token-menu', { state: 'detached', timeout: 3000 }).then(() => true, () => false));
  await host.keyboard.press('Control+k');
  await host.waitForSelector('#pal-in');
  for (const q of ['suspicion token', 'Centre 3', 'Werewolf']) { await host.fill('#pal-in', q); await host.waitForTimeout(200); await host.keyboard.press('Enter'); await host.waitForTimeout(250); }
  await until(async () => !!(await view(ann, code)).game.mine.suspicions.c2, 5000);
  check('the palette marks a centre card', same((await view(ann, code)).game.mine.suspicions.c2, ['werewolf']), (await view(ann, code)).game.mine.suspicions);
  await host.waitForTimeout(300);
  await shot(host, '07-centre-table');
  const noCard = await run('notes.token', ann, code, { center: 3, token: 'sage' }).then(() => null, e => String(e));
  check('a centre card the table lacks is refused', /no such centre card/.test(noCard ?? ''), noCard);

  console.log('\nprivacy');
  for (const [t, n] of [[bo, 'Bo'], [cy, 'Cy'], [di, 'Di']]) {
    const v = await view(t, code);
    check(`${n}'s view carries none of Ann's tokens`, same(v.game.mine.suspicions, {}) && !JSON.stringify(v).includes('team:werewolf'), v.game.mine.suspicions);
  }
  const refused = await run('notes.token', bo, code, { seat: 0, token: 'phoenix' }).then(() => null, e => String(e));
  check('a token the deck cannot hold is refused', /no Phoenix/.test(refused ?? ''), refused);

  console.log('\non a phone');
  const phone = await open(browser, ann, code, { width: 390, height: 844 }, { hasTouch: true, isMobile: true });
  await phone.waitForSelector('.seat');
  await phone.waitForTimeout(2500);
  check('the phone shows the two tokens on Cy', (await seatOf(phone, 'Cy').locator('.token-chip').count()) === 2);
  await seatOf(phone, 'Bo').locator('.seat-tokens').tap();
  await phone.waitForSelector('.token-menu');
  await shot(phone, '05-phone-menu');
  const box = await phone.locator('.token-menu').boundingBox();
  check('the phone menu fits the screen', !!box && box.x >= 0 && box.x + box.width <= 390 && box.y >= 0, box);
  await phone.locator('.token-menu .token-close').tap();

  check('the phone shows the three tokens on Centre 1', (await centreCard(phone, 0).locator('.token-chip').count()) === 3);
  await shot(phone, '08-phone-centre');
  await centreCard(phone, 1).tap();
  await phone.waitForSelector('.token-menu');
  await phone.waitForTimeout(300);
  await shot(phone, '09-phone-centre-menu');
  const cbox = await phone.locator('.token-menu').boundingBox();
  check('the centre menu fits the phone', !!cbox && cbox.x >= 0 && cbox.x + cbox.width <= 390 && cbox.y >= 0 && cbox.y + cbox.height <= 844, cbox);
  await phone.locator('.token-menu .token-option', { hasText: /^Foal$/ }).tap();
  await until(async () => same((await view(ann, code)).game.mine.suspicions.c1, ['centaur']), 5000);
  check('a tap marks a centre card on the phone', same((await view(ann, code)).game.mine.suspicions.c1, ['centaur']));
  await phone.locator('.token-menu .token-close').tap();
  for (const center of [0, 1, 2]) await run('notes.clearTokens', ann, code, { center });

  await run('notes.clearTokens', ann, code, { seat: 2 });
  await until(async () => !(await view(ann, code)).game.mine.suspicions['2'], 5000);
  check('clearing a seat leaves the others', same((await view(ann, code)).game.mine.suspicions, { 3: ['spooker'] }), (await view(ann, code)).game.mine.suspicions);

  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nall ok');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
