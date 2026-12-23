/**
 * Browser check of the suspicion tokens and the wider Tracker. Against a local backend and `vite` (docs/architecture.md):
 *   CONVEX_AGENT_MODE=anonymous npx convex dev   ·   npx vite --port 5173   ·   node e2e/tokens.cjs
 * A fixed table of four: Ann (host) Tracker, Bo Foal, Cy Pickpocket, Di Spooker; centre Werewolf, Sage, Rustler.
 * The only scout dealt to a player is Bo's Foal, so Ann's trail names Bo and the Foal, pinned on Bo's seat.
 * In the day Ann puts a Werewolf token on Cy from the seat's tag, then a team token from the palette; only Ann's view
 * carries them; she marks the centre cards the same way; they can be taken off; a phone shows the same. Then the same
 * tokens by hand: dragged from the bar onto seats and centre cards, from place to place, and back to the bar, with the
 * mouse and with a finger, in the discussion and in the vote; and the counts and the teams' win conditions on the bar. Screenshots go to E2E_OUT (default: e2e/out/tokens).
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
/** The middle of an element. */
const mid = async loc => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const pile = (page, token) => page.locator(`.inplay [data-token="${token}"]`);
const count = (page, token) => page.locator('.inplay-pile', { has: page.locator(`[data-token="${token}"]`) }).locator('.pile-count').innerText();
/** A drag by hand. `during`: something to do while the token is held over its target. */
async function drag(page, from, to, during) {
  const a = await mid(from), b = 'x' in to ? to : await mid(to);
  await page.mouse.move(a.x, a.y); await page.mouse.down();
  await page.mouse.move(a.x + 6, a.y - 6, { steps: 2 }); await page.mouse.move(b.x, b.y, { steps: 8 });
  if (during) await during();
  await page.mouse.up(); await page.waitForTimeout(350);
}
/** The same with a finger (real touch input, so scrolling and touch-action play their part). */
async function swipe(page, from, to) {
  const cdp = await page.context().newCDPSession(page), a = await mid(from), b = await mid(to);
  const send = (type, p) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
  await send('touchStart', a);
  for (let i = 1; i <= 10; i++) { await send('touchMove', { x: a.x + (b.x - a.x) * i / 10, y: a.y + (b.y - a.y) * i / 10 }); await page.waitForTimeout(16); }
  await send('touchEnd'); await page.waitForTimeout(400);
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
  const nightTokens = await host.locator('.seat .token-tag').count();
  check('every seat offers a token button at night', nightTokens === 4, nightTokens);
  await seatOf(host, 'Di').locator('.token-tag').click();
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
  await seatOf(host, 'Cy').locator('.token-tag').click();
  await host.locator('.token-menu .token-option', { hasText: /^Werewolf$/ }).click();
  await until(async () => same((await view(ann, code)).game.mine.suspicions['2'], ['werewolf']), 5000);
  await host.waitForTimeout(400);
  check('Cy\'s seat shows Ann\'s Werewolf token', (await seatOf(host, 'Cy').locator('.token-tray .token-disc').count()) === 1);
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
  check('every centre card offers a token button', (await host.locator('.centre-card .token-tag').count()) === 3);
  await centreCard(host, 0).locator('.centre-card-face').click({ position: { x: 12, y: 12 } });
  await host.waitForSelector('.token-menu');
  check('clicking a centre card opens its menu', /Centre 1/.test(await host.locator('.token-menu-head').innerText()));
  for (const name of [/^Sage$/, /^Rustler$/, /^Centaur team$/]) { await host.locator('.token-menu .token-option', { hasText: name }).click(); await host.waitForTimeout(250); }
  await until(async () => (await view(ann, code)).game.mine.suspicions.c0?.length === 3, 5000);
  check('three tokens are stored on Centre 1, apart from seat 0', same((await view(ann, code)).game.mine.suspicions, { 2: ['werewolf', 'team:werewolf'], 3: ['spooker'], c0: ['sage', 'rustler', 'team:centaur'] }), (await view(ann, code)).game.mine.suspicions);
  await host.waitForTimeout(300);
  await shot(host, '06-centre-menu');
  await centreCard(host, 1).locator('.token-tag').click();
  await host.waitForTimeout(200);
  check('another card\'s button moves the menu there', /Centre 2/.test(await host.locator('.token-menu-head').innerText()));
  await centreCard(host, 1).locator('.token-tag').click();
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
  check('the phone shows the two tokens on Cy', (await seatOf(phone, 'Cy').locator('.token-tray .token-disc').count()) === 2);
  await seatOf(phone, 'Bo').locator('.token-tag').tap();
  await phone.waitForSelector('.token-menu');
  await shot(phone, '05-phone-menu');
  const box = await phone.locator('.token-menu').boundingBox();
  check('the phone menu fits the screen', !!box && box.x >= 0 && box.x + box.width <= 390 && box.y >= 0, box);
  await phone.locator('.token-menu .token-close').tap();

  check('the phone shows the three tokens on Centre 1', (await centreCard(phone, 0).locator('.token-tray .token-disc').count()) === 3);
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

  console.log('\nby hand, on a wide screen');
  const mine = async () => (await view(ann, code)).game.mine.suspicions;
  const stored = async want => !!(await until(async () => same(await mine(), want), 4000, 100));
  await run('notes.clearTokens', ann, code, {});
  await until(async () => (await host.locator('.token-tray .token-disc').count()) === 0, 4000, 100);
  await host.keyboard.press('Escape');
  check('the bar has a pile per team and per role, with counts', (await host.locator('.inplay-pile').count()) === 9 && (await count(host, 'team:centaur')) === '0/4' && (await count(host, 'werewolf')) === '0/1', await host.locator('.pile-count').allInnerTexts());
  const size = async loc => { const b = await loc.boundingBox(); return Math.round(b.width); };
  await drag(host, pile(host, 'werewolf'), seatOf(host, 'Cy').locator('.seat-media'), async () => {
    check('the seat under the carried token lights up', (await host.locator('[data-token-over] .seat-name').innerText()) === 'Cy');
    await shot(host, '10-carrying');
  });
  check('dropped on Cy, it is there and stored', (await stored({ 2: ['werewolf'] })) && (await seatOf(host, 'Cy').locator('.token-disc').count()) === 1, await mine());
  await host.mouse.move(5, 5); await host.waitForTimeout(400);
  check('it is as big on the seat as on the bar', (await size(seatOf(host, 'Cy').locator('.token-disc'))) === (await size(pile(host, 'werewolf'))));
  check('its pile counts it', (await count(host, 'werewolf')) === '1/1', await count(host, 'werewolf'));
  check('no copy is left in the hand, and no click followed', (await host.locator('.is-carried, .token-menu, .role-preview').count()) === 0);
  await drag(host, pile(host, 'sage'), seatOf(host, 'Cy').locator('.seat-media'));
  await drag(host, pile(host, 'team:werewolf'), seatOf(host, 'Cy').locator('.seat-media'));
  check('tokens stack on one seat', await stored({ 2: ['werewolf', 'sage', 'team:werewolf'] }), await mine());
  await drag(host, seatOf(host, 'Cy').locator('[data-token="sage"]'), centreCard(host, 0));
  check('a token carried from a seat to a centre card moves', await stored({ 2: ['werewolf', 'team:werewolf'], c0: ['sage'] }), await mine());
  await drag(host, pile(host, 'werewolf'), centreCard(host, 1));
  check('a second Werewolf token counts past the deck\'s one', (await count(host, 'werewolf')) === '2/1' && (await host.locator('.pile-count.is-over').count()) === 1, await count(host, 'werewolf'));
  await drag(host, seatOf(host, 'Cy').locator('[data-token="werewolf"]'), { x: 10, y: 400 });
  check('let go over nothing, it goes back where it was', (await seatOf(host, 'Cy').locator('[data-token="werewolf"]').count()) === 1 && (await stored({ 2: ['werewolf', 'team:werewolf'], c0: ['sage'], c1: ['werewolf'] })));
  await host.mouse.move(5, 5); await host.waitForTimeout(300);
  await shot(host, '11-placed');
  await drag(host, seatOf(host, 'Cy').locator('[data-token="team:werewolf"]'), host.locator('.inplay-track'));
  check('dropped on the bar, it is taken away', (await stored({ 2: ['werewolf'], c0: ['sage'], c1: ['werewolf'] })) && (await count(host, 'team:werewolf')) === '0/3', await mine());
  await seatOf(host, 'Cy').locator('.token-disc').click();
  check('a click on a placed token still opens the menu, showing what was dragged', (await host.locator('.token-menu .token-option.is-on').innerText()).trim() === 'Werewolf');
  await host.locator('.token-menu .token-option', { hasText: /^Pickpocket$/ }).click();
  check('a token from the menu is on the seat and counted', (await stored({ 2: ['werewolf', 'pickpocket'], c0: ['sage'], c1: ['werewolf'] })) && (await count(host, 'pickpocket')) === '1/1');
  await host.keyboard.press('Escape');
  { const a = await mid(pile(host, 'sage')), b = await mid(seatOf(host, 'Bo').locator('.seat-media'));
    await host.mouse.move(a.x, a.y); await host.mouse.down(); await host.mouse.move(b.x, b.y, { steps: 5 }); await host.keyboard.press('Escape'); await host.waitForTimeout(250); await host.mouse.up(); await host.waitForTimeout(250);
    check('Escape lets go without placing', !(await mine())['1'] && (await host.locator('.is-carried').count()) === 0); }
  await pile(host, 'team:centaur').hover();
  await host.waitForSelector('.team-preview');
  const wins = await host.locator('.team-preview').innerText();
  check('hovering a team\'s token says how it wins', /Centaur team/.test(wins) && /more Werewolves than Centaurs/.test(wins), wins);
  await shot(host, '12-team-wins');
  await host.mouse.move(5, 5);
  await pile(host, 'sage').hover();
  check('hovering a role\'s token shows its card', !!(await host.waitForSelector('.role-preview', { timeout: 3000 }).catch(() => null)));
  await host.mouse.move(5, 5);

  console.log('\nby hand, on a phone');
  await phone.waitForTimeout(300);
  await swipe(phone, pile(phone, 'team:werewolf'), seatOf(phone, 'Bo').locator('.seat-media'));
  check('a finger carries a token from the bar to a seat', await stored({ 1: ['team:werewolf'], 2: ['werewolf', 'pickpocket'], c0: ['sage'], c1: ['werewolf'] }), await mine());
  await swipe(phone, seatOf(phone, 'Cy').locator('[data-token="pickpocket"]'), centreCard(phone, 2));
  check('and from a seat to a centre card', await stored({ 1: ['team:werewolf'], 2: ['werewolf'], c0: ['sage'], c1: ['werewolf'], c2: ['pickpocket'] }), await mine());
  await shot(phone, '13-phone-placed');
  await swipe(phone, seatOf(phone, 'Bo').locator('.token-disc'), phone.locator('.inplay-track'));
  check('and back to the bar', await stored({ 2: ['werewolf'], c0: ['sage'], c1: ['werewolf'], c2: ['pickpocket'] }), await mine());
  await pile(phone, 'team:werewolf').tap();
  check('a tap on a team\'s token pins how it wins', !!(await phone.waitForSelector('.team-preview.is-pinned', { timeout: 3000 }).catch(() => null)));
  await shot(phone, '14-phone-team-wins');
  await phone.locator('.team-preview').tap();
  check('and a tap on it closes it', (await phone.locator('.team-preview').count()) === 0);

  console.log('\nin the vote');
  await run('setup.setTimer', ann, code, { timer: 'vote', seconds: 60 }).catch(() => {});
  for (const t of [ann, bo, cy, di]) await run('day.ready', t, code, { ready: true });
  await until(async () => (await view(ann, code)).phase === 'vote', 8000);
  await host.waitForTimeout(2600);
  await drag(host, seatOf(host, 'Cy').locator('[data-token="werewolf"]'), seatOf(host, 'Di').locator('.seat-media'));
  check('tokens still move in the vote, and moving one casts no vote', (await stored({ 3: ['werewolf'], c0: ['sage'], c1: ['werewolf'], c2: ['pickpocket'] })) && (await view(ann, code)).game.mine.vote === null, await mine());
  await shot(host, '15-vote');
  await seatOf(host, 'Di').locator('.token-disc').click();
  await until(async () => (await view(ann, code)).game?.mine?.vote === 3, 3000, 100);
  check('a click on a token in the vote is a vote for the seat it lies on', (await view(ann, code)).game?.mine?.vote === 3);

  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nall ok');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
