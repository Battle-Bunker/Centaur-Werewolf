/**
 * Browser check of the night: the Advanced configuration panel (night order, stacks) and a whole planned night,
 * against a local backend and `vite` (see docs/architecture.md):
 *   CONVEX_AGENT_MODE=anonymous npx convex dev   ·   npx vite --port 5173   ·   node e2e/night-order.cjs
 * The basic setup shows no order editor; the host opens Advanced, reorders by keyboard, by dragging and (on a phone) by
 * buttons, unpacks and re-stacks a stack, sees warnings on the rows they concern, is refused an order that cannot be
 * played, and resets. Another player reads the panel on a phone. Then a night is planned (one rule through the plan
 * editor), resolves at once when everyone is ready, and each player reads a personal timeline.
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
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function open(browser, token, code, viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.log('[pageerror]', String(e).slice(0, 300)); failed++; });
  await page.goto(APP + '/#/' + code);
  await page.waitForSelector('[data-open-advanced]');
  return page;
}
/** The rows of the order editor: the action's name, and "×n" for a stack or group. */
const rows = page => page.$$eval('.advanced .order-row', els => els.map(e => { const b = e.querySelector('.order-text > b'); return b.childNodes[0].textContent + (b.querySelector('.order-count')?.textContent ?? ''); }));
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });
const fits = (page, sel) => page.evaluate(s => { const el = document.querySelector(s); return document.documentElement.scrollWidth <= window.innerWidth + 1 && (!el || el.scrollWidth <= el.clientWidth + 1); }, sel);
const stored = async (t, code) => (await view(t, code)).settings.nightOrder;

(async () => {
  // A play-test table of four, the deal fixed: Ann (host) Sage, Bo Glamour, Cy and Di both Rustlers; centre Centaur, Sentry, Gleaner.
  const [ann, bo, cy, di] = ['ann', 'bo', 'cy', 'di'].map(tok);
  const { code } = await run('room.create', ann, undefined, { name: 'Ann', playtest: true });
  for (const [t, name] of [[bo, 'Bo'], [cy, 'Cy'], [di, 'Di']]) await run('room.join', t, undefined, { code, name });
  const DECK = ['sage', 'glamour', 'rustler', 'rustler', 'centaur', 'sentry', 'gleaner'];
  for (const role of (await view(ann, code)).settings.deck) await run('setup.removeRole', ann, code, { role });
  for (const role of DECK) await run('setup.addRole', ann, code, { role });
  const ids = (await view(ann, code)).players;
  await run('setup.fixDeal', ann, code, { seats: ['Ann', 'Bo', 'Cy', 'Di'].map(n => ids.find(p => p.name === n).id), cards: DECK, nightSeed: 7 });
  await run('setup.setTimer', ann, code, { timer: 'dusk', seconds: 90 });
  console.log(`room ${code}`);

  const browser = await chromium.launch();
  const host = await open(browser, ann, code, { width: 1280, height: 1100 });
  const guest = await open(browser, bo, code, { width: 390, height: 844 }, { deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const DEFAULT = ['Glean a role', 'The pack wakes', 'Cast a glamour', 'Read a card', 'Look at the centre', 'Peek and trade×2', 'Check the watch'];

  console.log('\nthe basic setup');
  check('the basic setup shows no night-order editor, only a way into the Night order panel', await host.locator('.night-order').count() === 0 && await host.locator('[data-open-advanced]').isVisible());
  check('and no word about the night order while it is the default', await host.locator('.advanced-entry [role="status"]').count() === 0);
  await host.locator('[data-open-advanced]').scrollIntoViewIfNeeded();
  await shot(host, '01-basic-setup');

  console.log('\nthe Advanced panel');
  await host.locator('[data-open-advanced]').click();
  await host.waitForSelector('.advanced .order-row');
  check('opened on purpose, it lists the deck\'s night actions in the default order, the two Rustlers as one stack', same(await rows(host), DEFAULT), (await rows(host)).join(' | '));
  check('each row shows the performing cards with their art, a description and its kind', await host.$$eval('.advanced .order-row', r => r.every(x => x.querySelector('.order-arts img') && x.querySelector('.order-does').textContent.length > 10)) && /Stack: one after another/.test(await host.locator('.order-row', { hasText: 'Peek and trade' }).innerText()) && /Copy phase/.test(await host.locator('.order-row', { hasText: 'Glean a role' }).innerText()) && /Group/.test(await host.locator('.order-row', { hasText: 'The pack wakes' }).innerText()));
  check('reset is not offered while the order is the default', await host.locator('[data-command="setup.resetNightOrder"]').isDisabled());
  await shot(host, '02-advanced-default');

  console.log('\nreorder by keyboard');
  const handle = name => host.locator('.advanced .order-row', { hasText: name }).locator('.order-handle');
  await handle('Read a card').focus();
  await host.keyboard.press('ArrowUp');
  const afterKey = ['Glean a role', 'The pack wakes', 'Read a card', 'Cast a glamour', 'Look at the centre', 'Peek and trade×2', 'Check the watch'];
  await until(async () => same(await stored(ann, code), ['glean', 'pack', 'read', 'glamour', 'glance', 'rustle', 'watch']), 5000);
  check('ArrowUp on a focused handle moves the entry one place earlier', same(await rows(host), afterKey), (await rows(host)).join(' | '));
  check('focus stays on the moved row\'s handle', await host.evaluate(() => document.activeElement?.getAttribute('data-handle')) === 'read');
  const warn = await host.locator('.order-row', { hasText: 'Cast a glamour' }).locator('.order-issue').innerText().catch(() => '');
  check('a warning appears on the row it concerns, naming the consequence', /"Read a card" would look before "Cast a glamour" casts its disguise, so "Cast a glamour" could never fool that look\./.test(warn), warn);
  await shot(host, '03-keyboard-warning');

  console.log('\nreorder by dragging');
  await handle('Check the watch').scrollIntoViewIfNeeded();
  const grip = await handle('Check the watch').boundingBox(), target = await host.locator('.advanced .order-row', { hasText: 'Cast a glamour' }).boundingBox();
  await host.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await host.mouse.down();
  await host.mouse.move(grip.x + grip.width / 2, target.y + target.height / 2, { steps: 12 });
  await host.mouse.move(grip.x + grip.width / 2, target.y + 4, { steps: 4 });
  await shot(host, '04-dragging');
  await host.mouse.up();
  await until(async () => same(await stored(ann, code), ['glean', 'pack', 'read', 'watch', 'glamour', 'glance', 'rustle']), 5000);
  check('dragging a handle drops the entry where it was let go', same(await rows(host), ['Glean a role', 'The pack wakes', 'Read a card', 'Check the watch', 'Cast a glamour', 'Look at the centre', 'Peek and trade×2']), (await rows(host)).join(' | '));
  check('the new place carries its own warning', (await host.locator('.order-row', { hasText: 'Peek and trade' }).locator('.order-issue').allInnerTexts()).some(t => /"Check the watch" would come before "Peek and trade", and would not notice/.test(t)));

  console.log('\nstacks');
  await host.locator('[data-unpack="rustle"]').click();
  await until(async () => same(await stored(ann, code), ['glean', 'pack', 'read', 'watch', 'glamour', 'glance', 'rustle#1', 'rustle#2']), 5000);
  check('unpacking a stack gives each copy an entry of its own', same((await rows(host)).slice(-2), ['Peek and trade', 'Peek and trade']) && (await host.locator('.order-row', { hasText: 'One copy of a stack' }).count()) === 2, (await rows(host)).join(' | '));
  await host.locator('[data-handle="rustle#1"]').focus();
  for (let i = 0; i < 4; i++) await host.keyboard.press('ArrowUp');
  await until(async () => same(await stored(ann, code), ['glean', 'pack', 'rustle#1', 'read', 'watch', 'glamour', 'glance', 'rustle#2']), 5000);
  check('the copies can be placed at different points of the night', same(await stored(ann, code), ['glean', 'pack', 'rustle#1', 'read', 'watch', 'glamour', 'glance', 'rustle#2']), JSON.stringify(await stored(ann, code)));
  check('no row carries which card or player is which copy', !/\b(Cy|Di)\b|\bseat\b/.test(await host.locator('.advanced .order-list').innerText()));
  await shot(host, '05-unpacked');
  await host.locator('[data-unpack="rustle"]').click();
  await until(async () => same(await stored(ann, code), ['glean', 'pack', 'rustle', 'read', 'watch', 'glamour', 'glance']), 5000);
  await until(async () => (await rows(host)).length === 7, 5000);
  check('re-stacking gathers them back into one entry', (await rows(host)).filter(r => /Peek and trade/.test(r)).join() === 'Peek and trade×2', (await rows(host)).join(' | '));

  console.log('\nan order the engine cannot run');
  const before = await rows(host);
  await handle('Glean a role').focus();
  await host.keyboard.press('ArrowDown');
  await host.waitForSelector('.toast', { timeout: 5000 }).catch(() => {});
  const toast = await host.locator('.toast').first().innerText().catch(() => '');
  check('moving the copy out of the copy phase is refused with the reason', /cannot be played: "Glean a role" would come after "The pack wakes"/.test(toast), toast);
  check('and the order is unchanged', same(await rows(host), before));
  await shot(host, '06-blocked');

  console.log('\nanother player, on a phone');
  check('the basic setup says one line about a custom order', /Custom night order/.test(await guest.locator('.advanced-entry').innerText()));
  await guest.locator('[data-open-advanced]').tap();
  await guest.waitForSelector('.advanced .order-row');
  check('a player who is not the host can open the panel and sees the same order', same(await rows(guest), before));
  check('read-only: no handles, no buttons, no unpack, no reset', await guest.locator('.advanced .order-handle, .advanced .order-nudge, .advanced .order-unpack, .advanced [data-command="setup.resetNightOrder"]').count() === 0);
  check('the panel fits a phone\'s width', await fits(guest, '.advanced'));
  await shot(guest, '07-phone-readonly');
  await guest.keyboard.press('Escape');

  console.log('\nreset');
  await host.locator('[data-command="setup.resetNightOrder"]').click();
  await until(async () => (await stored(ann, code)) === undefined, 5000);
  check('reset returns to the default order, stacked, and clears the warnings', same(await rows(host), DEFAULT) && await host.locator('.advanced .order-issue').count() === 0 && (await stored(ann, code)) === undefined);
  await host.keyboard.press('Escape');
  check('closing the panel returns to the basic setup, with no custom-order line', await host.locator('.advanced').count() === 0 && await host.locator('.advanced-entry [role="status"]').count() === 0);

  console.log('\nthe host on a phone');
  const phone = await open(browser, ann, code, { width: 390, height: 844 }, { deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await phone.locator('[data-open-advanced]').tap();
  await phone.waitForSelector('.advanced .order-row');
  await phone.locator('.advanced .order-row', { hasText: 'Read a card' }).getByLabel('Move Read a card earlier').tap();
  await until(async () => same(await stored(ann, code), ['glean', 'pack', 'read', 'glamour', 'glance', 'rustle', 'watch']), 5000);
  check('the earlier and later buttons reorder by touch', same(await rows(phone), afterKey), (await rows(phone)).join(' | '));
  check('the host\'s panel fits a phone\'s width too', await fits(phone, '.advanced'));
  await shot(phone, '08-phone-host');
  await phone.context().close();

  console.log('\na planned night, in the host\'s order');
  // The reading now comes before the glamour: Bo disguises their own card as a Centaur, and Ann reads Bo's card.
  const ORDER = ['Glean a role', 'The pack wakes', 'Read a card', 'Cast a glamour', 'Look at the centre', 'Peek and trade', 'Check the watch'];
  const t0 = Date.now();
  await run('game.start', ann, code);
  await host.waitForSelector('.track-plan .turn');
  const track = await host.$$eval('.track-plan .turn-name', els => els.map(e => e.childNodes[0].textContent));
  check('the night is one planning phase: a countdown, and the order it will resolve in', same(track, ORDER) && /Plan your night/.test(await host.locator('.now').innerText()), track.join(' | '));
  check('there are no turns: nothing has happened yet for anyone', (await view(ann, code)).game.mine.journal.length === 0);
  // Ann writes her rule in the plan editor: one click on Bo's tile.
  await host.locator('.plan .step', { hasText: "Read a player's card" }).locator('.target', { hasText: 'Bo' }).click();
  await until(async () => !!(await view(ann, code)).game.mine.plan.read, 5000);
  check('a click in the plan editor writes the rule (nothing is resolved yet)', same((await view(ann, code)).game.mine.plan.read, { branches: [], otherwise: { kind: 'pick', targets: [{ i: 1, k: 'p' }] } }) && (await view(ann, code)).game.mine.journal.length === 0, JSON.stringify((await view(ann, code)).game.mine.plan));
  check('the editor offers a target rule beside the fixed targets', await host.locator('.plan .chip-rule').count() >= 1);
  await host.waitForTimeout(3500);
  await shot(host, '09-night-planning');
  await guest.waitForSelector('.plan');
  check('the plan editor fits a phone\'s width, with the Ready button in the panel', await fits(guest, '.plan') && await guest.locator('.plan [data-command="night.ready"]').count() === 1 && await guest.locator('.now [data-command="night.ready"]').count() === 0);
  await guest.locator('.plan-ready').scrollIntoViewIfNeeded();
  await shot(guest, '10-night-phone');
  await run('night.planStep', bo, code, { step: 'glamour', plan: { branches: [], otherwise: { kind: 'pick', targets: [{ k: 'p', i: 1 }], role: 'centaur' } } });
  for (const t of [cy, di]) {
    await run('night.planStep', t, code, { step: 'peek', plan: { branches: [], otherwise: { kind: 'pick', targets: [{ k: 'p', i: 0 }] } } });
    await run('night.planStep', t, code, { step: 'trade', plan: { branches: [], otherwise: { kind: 'skip' } } });
  }
  for (const t of [bo, cy, di]) await run('night.ready', t, code, { ready: true });
  check('the night waits for the last player', (await view(ann, code)).phase === 'night');
  await host.locator('[data-command="night.ready"]').first().click();
  await until(async () => (await view(ann, code)).phase === 'day', 8000);
  const took = (Date.now() - t0) / 1000;
  check(`the whole night resolved at once when everyone was ready (${took.toFixed(1)}s of a 90s planning time)`, (await view(ann, code)).phase === 'day' && took < 45);

  console.log('\nthe personal timeline');
  const mine = (await view(ann, code)).game.mine;
  const acted = mine.timeline.filter(r => r.events.length);
  check('the reading came before the disguise: the Sage saw the true card, at the entry "Read a card"', acted.length === 1 && acted[0].name === 'Read a card' && acted[0].position === 3 && acted[0].events[0].ev.roles[0] === 'glamour', JSON.stringify(acted));
  await host.getByText('Your day', { exact: true }).click();
  await host.waitForSelector('.timeline-row.is-mine');
  check('the panel shows it: the entry, and what was learned there', /Read a card/.test(await host.locator('.timeline-row.is-mine').innerText()) && /Glamour/.test(await host.locator('.timeline-row.is-mine').innerText()));
  await host.waitForTimeout(3500);
  check('headed, like the result\'s log, by the character of the deck that performs it', /Sage/.test(await host.locator('.timeline-row.is-mine .log-turn').innerText()) && await host.locator('.timeline-row.is-mine .log-turn img').count() === 1);
  await host.locator('.timeline').scrollIntoViewIfNeeded();
  await shot(host, '11-day-timeline');
  const rustlers = await Promise.all([cy, di].map(async t => (await view(t, code)).game.mine));
  check('each Rustler sees its events at the stack\'s entry, with no place within it (the rule is off)', rustlers.every(m => m.timeline.filter(r => r.events.length).map(r => r.entry).join() === 'rustle' && !/instance/.test(JSON.stringify([m.timeline, m.journal]))));
  check('the two Rustlers\' views do not tell them apart', same(...rustlers.map(m => m.timeline.map(r => [r.position, r.entry, r.count, r.events.map(e => [e.step, e.via, e.ev.kind])]))));

  // The day and the count, then the post-game log.
  for (const t of [ann, bo, cy, di]) await run('day.ready', t, code, { ready: true });
  for (const [t, seat] of [[ann, 3], [bo, 3], [cy, 3], [di, 0]]) await run('day.vote', t, code, { seat });
  await host.waitForSelector('.result .log .log-turn');
  const logTurns = await host.$$eval('.result .log .log-turn b', els => els.map(e => e.textContent.replace(/ ×\d+$/, '')));
  check('the post-game log lists the night in the order it ran', logTurns.filter(t => ORDER.includes(t)).join('|') === ORDER.join('|'), logTurns.join(' | '));
  check('and reveals the order within the stack of Rustlers', /acted 1 of 2 in this stack/.test(await host.locator('.result .log').innerText()) && /acted 2 of 2 in this stack/.test(await host.locator('.result .log').innerText()));
  check('a group\'s entry names every character of the deck that takes part', /Glamour/.test(await host.locator('.result .log-turn', { hasText: 'The pack wakes' }).innerText()));
  await host.locator('.result .log').scrollIntoViewIfNeeded();
  await shot(host, '12-result-log');
  check('the game recorded the order in force', same((await view(ann, code)).game.order, ['glean', 'pack', 'read', 'glamour', 'glance', 'rustle', 'watch']) && !!(await view(ann, code)).game.final.fingerprint);

  await browser.close();
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
