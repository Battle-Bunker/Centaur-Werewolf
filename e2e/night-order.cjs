/**
 * Browser check of the configurable night order, against a local backend and `vite` (see docs/architecture.md):
 *   CONVEX_AGENT_MODE=anonymous npx convex dev   ·   npx vite --port 5173   ·   node e2e/night-order.cjs
 * The host reorders the lobby's night-order list by keyboard, by dragging and (on a phone) by its buttons; a warning
 * appears on the row it concerns; an order the engine cannot run is refused; reset restores the default; another
 * player sees the list read-only; then a scripted night visibly runs in the host's order.
 * Screenshots go to E2E_OUT (default: e2e/out/night-order).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { run, view, tok, until, APP } = require('./lib.cjs');

const OUT = process.env.E2E_OUT || path.join(__dirname, 'out', 'night-order');
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok || !detail ? '' : `  →  ${detail}`}`); if (!ok) failed++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function open(browser, token, code, viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.log('[pageerror]', String(e).slice(0, 300)); failed++; });
  await page.goto(APP + '/#/' + code);
  await page.waitForSelector('.night-order .order-row');
  return page;
}
const names = page => page.$$eval('.night-order .order-row .order-text > b', els => els.map(e => e.textContent));
const shot = async (page, name, sel = '.night-order') => { await page.locator(sel).first().scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, name + '.png') }); };
const noOverflow = page => page.evaluate(() => { const row = document.querySelector('.night-order'); return document.documentElement.scrollWidth <= window.innerWidth + 1 && row.scrollWidth <= row.clientWidth + 1; });

(async () => {
  // A play-test table of four, the deal fixed: Ann (host) Sage, Bo Glamour, Cy Rustler, Di Werewolf; centre Centaur, Sentry, Gleaner.
  const [ann, bo, cy, di] = ['ann', 'bo', 'cy', 'di'].map(tok);
  const { code } = await run('room.create', ann, undefined, { name: 'Ann', playtest: true });
  for (const [t, name] of [[bo, 'Bo'], [cy, 'Cy'], [di, 'Di']]) await run('room.join', t, undefined, { code, name });
  const DECK = ['sage', 'glamour', 'rustler', 'werewolf', 'centaur', 'sentry', 'gleaner'];
  for (const role of (await view(ann, code)).settings.deck) await run('setup.removeRole', ann, code, { role });
  for (const role of DECK) await run('setup.addRole', ann, code, { role });
  const ids = (await view(ann, code)).players;
  await run('setup.fixDeal', ann, code, { seats: ['Ann', 'Bo', 'Cy', 'Di'].map(n => ids.find(p => p.name === n).id), cards: DECK, nightSeed: 7 });
  await run('setup.setTimer', ann, code, { timer: 'dusk', seconds: 8 });
  await run('setup.setTimer', ann, code, { timer: 'turn', seconds: 3 });
  console.log(`room ${code}`);

  const browser = await chromium.launch();
  const host = await open(browser, ann, code, { width: 1280, height: 1500 });
  const guest = await open(browser, bo, code, { width: 390, height: 844 }, { deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const DEFAULT = ['Glean a role', 'The Werewolves wake', 'Cast a glamour', 'Read a card', 'Look at the centre', 'Peek and trade', 'Check the watch'];

  console.log('\nthe lobby list');
  check('the host sees the deck\'s night actions in the default order', JSON.stringify(await names(host)) === JSON.stringify(DEFAULT), (await names(host)).join(' | '));
  check('each row shows the performing cards with their art and a description', await host.$$eval('.order-row', rows => rows.every(r => r.querySelector('.order-arts img') && r.querySelector('.order-who').textContent.length > 2 && r.querySelector('.order-does').textContent.length > 10)));
  check('a rider is named inside the turn it rides in', /Inside this turn: Meet the pack/.test(await host.locator('.order-row', { hasText: 'Cast a glamour' }).innerText()));
  check('it says the order is the default, and reset is not offered yet', /The default order/.test(await host.locator('.night-order .section-head').innerText()) && await host.locator('[data-command="setup.resetNightOrder"]').isDisabled());
  await shot(host, '01-lobby-default-host');

  console.log('\nreorder by keyboard');
  const handle = name => host.locator('.order-row', { hasText: name }).locator('.order-handle');
  await handle('Read a card').focus();
  await host.keyboard.press('ArrowUp');
  const afterKey = ['Glean a role', 'The Werewolves wake', 'Read a card', 'Cast a glamour', 'Look at the centre', 'Peek and trade', 'Check the watch'];
  await until(async () => JSON.stringify(await names(host)) === JSON.stringify(afterKey), 5000);
  check('ArrowUp on a focused handle moves the turn one place earlier', JSON.stringify(await names(host)) === JSON.stringify(afterKey), (await names(host)).join(' | '));
  check('focus stays on the moved row\'s handle', await host.evaluate(() => document.activeElement?.getAttribute('data-handle')) === 'read');
  const warn = await host.locator('.order-row', { hasText: 'Cast a glamour' }).locator('.order-issue').innerText().catch(() => '');
  check('a warning appears on the row it concerns, naming the consequence', /"Read a card" would look before "Cast a glamour" casts its disguise, so "Cast a glamour" could never fool that look\./.test(warn), warn);
  check('the list says it is changed from the default, and the server holds the order', /Changed from the default/.test(await host.locator('.night-order .section-head').innerText()) && JSON.stringify((await view(ann, code)).settings.nightOrder) === JSON.stringify(['glean', 'wolves', 'read', 'glamour', 'glance', 'rustle', 'watch']));
  check('the lobby\'s turn preview follows the new order', (await host.$$eval('.track-preview .turn-name', els => els.map(e => e.textContent.replace(/ ×\d+$/, '')))).join('|') === ['Dusk', ...afterKey].join('|'));
  await shot(host, '02-keyboard-warning');

  console.log('\nreorder by dragging');
  await handle('Check the watch').scrollIntoViewIfNeeded();
  const grip = await handle('Check the watch').boundingBox(), target = await host.locator('.order-row', { hasText: 'Cast a glamour' }).boundingBox();
  await host.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await host.mouse.down();
  await host.mouse.move(grip.x + grip.width / 2, target.y + target.height / 2, { steps: 12 });
  await host.mouse.move(grip.x + grip.width / 2, target.y + 4, { steps: 4 });
  await shot(host, '03-dragging');
  await host.mouse.up();
  const afterDrag = ['Glean a role', 'The Werewolves wake', 'Read a card', 'Check the watch', 'Cast a glamour', 'Look at the centre', 'Peek and trade'];
  await until(async () => JSON.stringify((await view(ann, code)).settings.nightOrder) === JSON.stringify(['glean', 'wolves', 'read', 'watch', 'glamour', 'glance', 'rustle']), 5000);
  check('dragging a handle drops the turn where it was let go', JSON.stringify(await names(host)) === JSON.stringify(afterDrag), (await names(host)).join(' | '));
  const watchWarn = await host.locator('.order-row', { hasText: 'Peek and trade' }).locator('.order-issue').allInnerTexts();
  check('the new place carries its own warning', watchWarn.some(t => /"Check the watch" would come before "Peek and trade", and would not notice/.test(t)), watchWarn.join(' / '));
  await shot(host, '04-after-drag');

  console.log('\nan order the engine cannot run');
  await handle('Glean a role').focus();
  await host.keyboard.press('ArrowDown');
  await host.waitForSelector('.toast', { timeout: 5000 }).catch(() => {});
  const toast = await host.locator('.toast').first().innerText().catch(() => '');
  check('moving the copy after another action is refused with the reason', /cannot be played: "Glean a role" would come after "The Werewolves wake"/.test(toast), toast);
  check('and the order is unchanged', JSON.stringify(await names(host)) === JSON.stringify(afterDrag));
  await shot(host, '05-blocked');

  console.log('\nanother player, on a phone');
  await until(async () => JSON.stringify(await names(guest)) === JSON.stringify(afterDrag), 5000);
  check('a player who is not the host sees the same order', JSON.stringify(await names(guest)) === JSON.stringify(afterDrag));
  check('read-only: no handles, no buttons, no reset', await guest.locator('.order-handle, .order-nudge, [data-command="setup.resetNightOrder"]').count() === 0);
  check('and the warnings', await guest.locator('.order-issue').count() >= 2);
  check('the list fits a phone\'s width', await noOverflow(guest));
  await shot(guest, '06-phone-readonly');

  console.log('\nreset');
  await host.locator('[data-command="setup.resetNightOrder"]').click();
  await until(async () => JSON.stringify(await names(host)) === JSON.stringify(DEFAULT), 5000);
  check('reset returns to the default order and clears the warnings', JSON.stringify(await names(host)) === JSON.stringify(DEFAULT) && await host.locator('.order-issue').count() === 0 && (await view(ann, code)).settings.nightOrder === undefined);
  await shot(host, '07-reset');

  console.log('\nthe host on a phone');
  const phone = await open(browser, ann, code, { width: 390, height: 844 }, { deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await phone.locator('.order-row', { hasText: 'Read a card' }).getByLabel('Move Read a card earlier').tap();
  await until(async () => JSON.stringify(await names(phone)) === JSON.stringify(afterKey), 5000);
  check('the earlier and later buttons reorder by touch', JSON.stringify(await names(phone)) === JSON.stringify(afterKey), (await names(phone)).join(' | '));
  check('the host\'s list fits a phone\'s width too', await noOverflow(phone));
  await shot(phone, '08-phone-host');
  await phone.context().close();

  console.log('\na scripted night in the host\'s order');
  // The reading now comes before the glamour: Bo disguises their own card as a Centaur, and Ann reads Bo's card.
  const CUSTOM = ['Glean a role', 'The Werewolves wake', 'Read a card', 'Cast a glamour', 'Look at the centre', 'Peek and trade', 'Check the watch'];
  await run('game.start', ann, code);
  await run('night.planStep', ann, code, { step: 'read', plan: { branches: [], otherwise: { kind: 'pick', targets: [{ k: 'p', i: 1 }] } } });
  await run('night.planStep', bo, code, { step: 'glamour', plan: { branches: [], otherwise: { kind: 'pick', targets: [{ k: 'p', i: 1 }], role: 'centaur' } } });
  await run('night.planStep', cy, code, { step: 'peek', plan: { branches: [], otherwise: { kind: 'pick', targets: [{ k: 'p', i: 0 }] } } });
  await run('night.planStep', cy, code, { step: 'trade', plan: { branches: [], otherwise: { kind: 'skip' } } });
  await host.waitForSelector('.track:not(.track-preview) .turn');
  const track = (await host.$$eval('.track .turn-name', els => els.map(e => e.textContent.replace(/ ×\d+$/, ''))));
  check('the night\'s turn track follows the host\'s order', track.join('|') === ['Dusk', ...CUSTOM].join('|'), track.join(' | '));
  await host.screenshot({ path: path.join(OUT, '09-night-dusk.png') });
  const seen = [];
  let shots = 0;
  while ((await view(ann, code)).phase === 'night') {
    const now = (await host.locator('.now h3 em').first().textContent({ timeout: 500 }).catch(() => null));
    if (now && seen[seen.length - 1] !== now) {
      seen.push(now);
      if (now === 'Read a card' || now === 'Cast a glamour') await host.screenshot({ path: path.join(OUT, `1${shots++}-night-${now.toLowerCase().replace(/\W+/g, '-')}.png`) });
      if (now === 'Cast a glamour') await guest.screenshot({ path: path.join(OUT, '12-night-phone.png') });
    }
    await sleep(150);
  }
  console.log(`       turns shown, in order: ${seen.join(' → ')}`);
  check('the "current night turn" display visits the turns in the host\'s order', seen.join('|') === CUSTOM.join('|'), seen.join(' | '));
  check('the phone\'s night view fits its width', await guest.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  const journal = (await view(ann, code)).game.mine.journal.filter(e => e.ev.kind === 'look');
  check('the reading came before the disguise: the Sage saw the true card, not the glamour', journal.length === 1 && journal[0].ev.roles[0] === 'glamour', JSON.stringify(journal.map(e => e.ev)));

  // The day and the count, then the post-game log.
  for (const t of [ann, bo, cy, di]) await run('day.ready', t, code, { ready: true });
  for (const [t, seat] of [[ann, 3], [bo, 3], [cy, 3], [di, 0]]) await run('day.vote', t, code, { seat });
  await host.waitForSelector('.log .log-turn');
  const logTurns = await host.$$eval('.log .log-turn b', els => els.map(e => e.textContent));
  check('the post-game log lists the night in the order it ran', logTurns.filter(t => CUSTOM.includes(t)).join('|') === CUSTOM.join('|'), logTurns.join(' | '));
  await host.locator('.log').scrollIntoViewIfNeeded();
  await host.screenshot({ path: path.join(OUT, '13-result-log.png') });
  const final = (await view(ann, code)).game.final;
  check('the game recorded the order in force', JSON.stringify((await view(ann, code)).game.order) === JSON.stringify(['glean', 'wolves', 'read', 'glamour', 'glance', 'rustle', 'watch']) && !!final.fingerprint);

  await browser.close();
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
