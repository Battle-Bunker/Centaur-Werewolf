/**
 * Browser check of the roles in play (docs/design/roles-in-play.md), against a local backend with the development
 * sign-in and `vite` (docs/auth.md):
 *   CONVEX_AGENT_MODE=anonymous npx convex dev   ·   npx vite --port 5173   ·   node e2e/roles-in-play.cjs
 * A play-test table of six with a ten-card deck (every team, a duplicate, a card with no night action) is played
 * through the night, the day, the vote and the result by commands; a wide screen and a phone look at the rail, the
 * full list and a card at each phase. Screenshots go to E2E_OUT (default: e2e/out/roles-in-play).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { run, view, tok, until, APP } = require('./lib.cjs');

const OUT = process.env.E2E_OUT || path.join(__dirname, 'out', 'roles-in-play');
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok || !detail ? '' : `  →  ${detail}`}`); if (!ok) failed++; };
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });

async function open(browser, token, code, viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.log('[pageerror]', String(e).slice(0, 300)); failed++; });
  await page.goto(APP + '/#/' + code);
  await page.waitForSelector('.lobby .setup, .table .seat');
  return page;
}
/** The rail as a reader would say it: "Werewolf team 3: Werewolf ×2, Glamour | …" (each pile's count is "x/n", or "n" once tokens cannot be placed). */
const rail = page => page.$$eval('.inplay .inplay-team', els => els.map(e => { const [team, ...roles] = [...e.querySelectorAll('.inplay-pile')].map(li => ({ name: li.querySelector('.inplay-name').textContent, n: li.querySelector('.pile-count').textContent.split('/').pop() })); return `${team.name} ${team.n}: ${roles.map(r => r.name + (r.n > 1 ? ' ×' + r.n : '')).join(', ')}`; }).join(' | '));
const fitsWidth = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
/** Nothing of the rail lies over the table's seats or its centre. */
const clearOfTable = page => page.evaluate(() => {
  const r = document.querySelector('.inplay').getBoundingClientRect();
  return [...document.querySelectorAll('.table .seat, .table .centre')].every(el => { const b = el.getBoundingClientRect(); return b.bottom <= r.top + 1 || b.top >= r.bottom - 1; });
});
const waitCurtain = page => page.waitForTimeout(6500); // the phase curtain, then the phase's toast

(async () => {
  const names = ['Ann', 'Bo', 'Cy', 'Di', 'Eli', 'Fay'];
  const tokens = names.map(n => tok(n.toLowerCase()));
  const [ann, bo] = tokens;
  const { code } = await run('room.create', ann, undefined, { name: 'Ann', playtest: true });
  for (let i = 1; i < names.length; i++) await run('room.join', tokens[i], undefined, { code, name: names[i] });
  // Seats: Ann Sage, Bo Werewolf, Cy Rustler, Di Phoenix, Eli Rustler, Fay Kindler; centre: Werewolf, Glamour, Chiron, Oxpecker.
  const DECK = ['sage', 'werewolf', 'rustler', 'phoenix', 'rustler', 'kindler', 'werewolf', 'glamour', 'chiron', 'oxpecker'];
  await run('setup.setCenter', ann, code, { count: 4 });
  for (const role of (await view(ann, code)).settings.deck) await run('setup.removeRole', ann, code, { role });
  for (const role of DECK) await run('setup.addRole', ann, code, { role });
  const ids = (await view(ann, code)).players;
  await run('setup.fixDeal', ann, code, { seats: names.map(n => ids.find(p => p.name === n).id), cards: DECK, nightSeed: 7 });
  await run('setup.setTimer', ann, code, { timer: 'dusk', seconds: 300 });
  await run('setup.setTimer', ann, code, { timer: 'vote', seconds: 120 });
  console.log(`room ${code}`);

  const browser = await chromium.launch();
  // Bo is an ordinary player (the host of a play-test table sees the deal on the seats).
  const wide = await open(browser, bo, code, { width: 1440, height: 900 });
  const phone = await open(browser, tokens[2], code, { width: 390, height: 844 }, { deviceScaleFactor: 2, hasTouch: true, isMobile: true });

  console.log('\nthe lobby');
  check('no rail in the lobby: the deck builder shows the deck there', await wide.locator('.inplay').count() === 0);
  await wide.locator('.deck-group').first().waitFor();
  check('the lobby deck list is drawn by the shared section and row', await wide.locator('details.deck-group .deck-role .role-token.deck-role-art').count() >= 8);
  await shot(wide, '00-lobby-1440');

  console.log('\nthe night');
  await run('game.start', ann, code, {});
  await wide.waitForSelector('.inplay');
  await phone.waitForSelector('.inplay');
  await waitCurtain(wide);
  const WANT = 'Werewolf team 3: Werewolf ×2, Glamour | Centaur team 4: Sage, Rustler ×2, Chiron | Pyre 2: Phoenix, Kindler | Loner 1: Oxpecker';
  const said = await rail(wide);
  check('the rail lists every character by team with counts, in the deck builder\'s order, not the deal\'s', said === WANT, said);
  check('it states the size of the deck', /10 cards: 6 players \+ 4 centre/.test(await wide.locator('.inplay-total').innerText()));
  check('it lies under the table, over no seat and not over the centre', await clearOfTable(wide));
  check('a duplicate is one pile with its count on the corner, and each team has a pile', await wide.locator('.inplay-team.team-centaur .pile-count').nth(2).innerText() === '0/2' && await wide.locator('.inplay-token').count() === 12);
  await shot(wide, '01-night-1440-panel');
  await wide.keyboard.press('n');
  await wide.waitForTimeout(400);
  check('with the side panel closed every pile fits on the rail', await wide.evaluate(() => { const t = document.querySelector('.inplay-track'); return t.scrollWidth <= t.clientWidth + 1; }));
  await shot(wide, '02-night-1440-no-panel');
  await wide.keyboard.press('n');
  await wide.waitForTimeout(300);

  // A card, by pointer and by keyboard.
  await wide.locator('.inplay-team.team-centaur .inplay-token').nth(2).hover();
  await wide.waitForSelector('.role-preview');
  check('hovering an icon shows the full card and the whole rule', (await wide.locator('.role-preview .rcard').count()) === 1 && /Rustler/.test(await wide.locator('.role-preview h3').innerText()) && (await wide.locator('.role-preview .role-detail-rule').innerText()).length > 60);
  check('the card stays on the screen', await wide.evaluate(() => { const b = document.querySelector('.role-preview').getBoundingClientRect(); return b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight; }));
  await shot(wide, '03-night-1440-card');
  await wide.mouse.move(700, 300);
  await wide.waitForSelector('.role-preview', { state: 'detached' });
  await wide.locator('.inplay-summary').focus();
  await wide.keyboard.press('Tab');
  check('Tab reaches a team\'s token first, and focus says how it wins', await wide.locator('.team-preview').count() === 1);
  await wide.keyboard.press('Tab');
  check('Tab reaches the icons, and focus shows the card', await wide.evaluate(() => !!document.activeElement?.closest('.inplay-token')) && await wide.locator('.role-preview').count() === 1);
  await wide.keyboard.press('Escape');
  await wide.evaluate(() => document.activeElement?.blur());

  // The full list.
  await wide.keyboard.press('d');
  await wide.waitForSelector('.inplay-sheet .deck-role');
  const heads = await wide.$$eval('.inplay-sheet .deck-group-head', els => els.map(e => e.querySelector('b').textContent + ' · ' + e.querySelector('.deck-group-count').textContent));
  check('D opens the full list: the lobby\'s team sections with their counts', JSON.stringify(heads) === JSON.stringify(['Werewolf team · 3 in the deck', 'Centaur team · 4 in the deck', 'Pyre · 2 in the deck', 'Loner (wins alone) · 1 in the deck']), heads.join(' | '));
  check('each row has the count, and a card with no night action is listed', await wide.locator('.inplay-sheet .deck-role', { hasText: 'Rustler' }).locator('.stepper-n').innerText() === '×2' && await wide.locator('.inplay-sheet .deck-role', { hasText: 'Chiron' }).count() === 1);
  check('it is read-only: no search, no steppers', await wide.locator('.inplay-sheet .stepper, .inplay-sheet .deck-search').count() === 0);
  await shot(wide, '04-night-1440-full-list');
  await wide.keyboard.press('Escape');
  await wide.waitForSelector('.inplay-sheet', { state: 'detached' });

  // Folded, and remembered.
  await wide.locator('.inplay-toggle').click();
  check('the chevron folds the rail to one line of team counts', await wide.locator('.inplay.is-folded').count() === 1 && await wide.locator('.inplay-token').count() === 0 && /Werewolf3/.test((await wide.locator('.inplay-track').innerText()).replace(/\s/g, '')));
  await shot(wide, '05-night-1440-folded');
  await wide.reload();
  await wide.waitForSelector('.inplay');
  check('folded is remembered after a reload', await wide.locator('.inplay.is-folded').count() === 1);
  await wide.locator('.inplay-toggle').click();
  check('and it opens again', await wide.locator('.inplay.is-open .inplay-token').count() === 12);

  // The phone.
  await waitCurtain(phone);
  check('phone: the piles are on the rail too', await phone.locator('.inplay.is-narrow.is-open .inplay-token').count() === 12 && await fitsWidth(phone) && await clearOfTable(phone));
  await shot(phone, '06-night-390-open');
  await phone.locator('.inplay-toggle').tap();
  check('phone, folded: one line with the teams\' counts', await phone.locator('.inplay.is-narrow').count() === 1 && (await phone.locator('.inplay-track').innerText()).replace(/\s/g, '') === 'W3C4P2L1', (await phone.locator('.inplay-track').innerText()).replace(/\s/g, ''));
  check('phone: nothing overflows sideways, and the line is under the table', await fitsWidth(phone) && await clearOfTable(phone));
  await shot(phone, '06-night-390');
  { const b = await phone.locator('.inplay-team').last().boundingBox(); await phone.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); }
  await phone.waitForSelector('.inplay-sheet .deck-role');
  await phone.waitForTimeout(450);
  check('phone: a tap anywhere on the line opens the full list as a sheet from the bottom', await phone.evaluate(() => { const b = document.querySelector('.inplay-sheet').getBoundingClientRect(); return Math.abs(b.bottom - innerHeight) < 2 && b.width >= innerWidth - 1; }));
  await shot(phone, '07-night-390-sheet');
  await phone.locator('.inplay-sheet .deck-role', { hasText: 'Glamour' }).locator('.role-token').tap();
  await phone.waitForSelector('.role-preview');
  check('phone: a tap on a picture shows the full card inside the screen', await phone.evaluate(() => { const b = document.querySelector('.role-preview').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight; }));
  await shot(phone, '08-night-390-card');
  // On a phone the card is pinned (a small dialog over the list): close it by its own button.
  await phone.locator('.role-preview-close').tap();
  await phone.waitForSelector('.role-preview', { state: 'detached' });
  await phone.locator('.inplay-sheet .modal-close').tap();
  await phone.waitForSelector('.inplay-sheet', { state: 'detached' });

  console.log('\nthe day');
  for (const t of tokens) await run('night.ready', t, code, { ready: true });
  await until(async () => (await view(ann, code)).phase === 'day');
  await wide.waitForSelector('.app[data-phase="day"]');
  await waitCurtain(wide);
  check('day: the same rail, in the day\'s colours', await rail(wide) === WANT && await clearOfTable(wide));
  await shot(wide, '09-day-1440-panel');
  await wide.keyboard.press('n');
  await wide.waitForTimeout(400);
  await shot(wide, '10-day-1440-no-panel');
  await wide.keyboard.press('n');
  await wide.locator('.inplay-summary').click();
  await wide.waitForSelector('.inplay-sheet .deck-role');
  await wide.locator('.inplay-sheet .deck-role', { hasText: 'Phoenix' }).locator('.role-token').first().hover();
  await wide.waitForSelector('.role-preview');
  await shot(wide, '11-day-1440-full-list-card');
  await wide.keyboard.press('Escape');
  await wide.mouse.move(700, 300);
  await wide.evaluate(() => document.activeElement?.blur());
  await waitCurtain(phone);
  check('phone, day: the line is there', await phone.locator('.inplay.is-narrow').count() === 1 && await fitsWidth(phone));
  await shot(phone, '12-day-390');
  await phone.locator('.inplay-summary').tap();
  await phone.waitForSelector('.inplay-sheet .deck-role');
  await phone.waitForTimeout(450);
  await shot(phone, '13-day-390-sheet');
  await phone.locator('.inplay-sheet .modal-close').tap();

  console.log('\nthe vote');
  for (const t of tokens) await run('day.ready', t, code, { ready: true });
  await until(async () => (await view(ann, code)).phase === 'vote');
  await wide.waitForSelector('.app[data-phase="vote"]');
  await waitCurtain(wide);
  check('vote: the rail is there and covers no seat of the ballot', await rail(wide) === WANT && await clearOfTable(wide));
  await shot(wide, '14-vote-1440-panel');
  await wide.keyboard.press('n');
  await wide.waitForTimeout(400);
  await shot(wide, '15-vote-1440-no-panel');
  await wide.keyboard.press('n');
  await waitCurtain(phone);
  await shot(phone, '16-vote-390');

  console.log('\nthe result');
  const seats = (await view(ann, code)).players;
  for (let i = 0; i < tokens.length; i++) await run('day.vote', tokens[i], code, { seat: seats[i === 1 ? 0 : 1].seat });
  await until(async () => (await view(ann, code)).phase === 'ended');
  await wide.waitForSelector('.app[data-phase="ended"]');
  await wide.waitForTimeout(5000);
  check('result: the rail stays', await rail(wide) === WANT && await clearOfTable(wide));
  await shot(wide, '17-result-1440-panel');
  await wide.keyboard.press('n');
  await wide.waitForTimeout(400);
  await shot(wide, '18-result-1440-no-panel');
  await phone.waitForTimeout(1500);
  check('phone, result: the line is there', await phone.locator('.inplay.is-narrow').count() === 1 && await fitsWidth(phone));
  await shot(phone, '19-result-390');

  await browser.close();
  console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
