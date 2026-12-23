/**
 * Browser check of the character gallery (docs/design/character-gallery.md), against a local backend and `vite`:
 *   CONVEX_AGENT_MODE=anonymous npx convex dev   ·   npx vite --port 5173   ·   node e2e/gallery.cjs
 * The host opens it from the deck section, switches team tabs, narrows by facets (night verb and whose card matched
 * together), adds and takes out cards from the grid and from the detail pane, and sees the deck meter follow. On a
 * phone, the filters fold behind a button and the detail replaces the grid. A guest reads it without steppers.
 * Screenshots go to E2E_OUT (default: e2e/out/gallery).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { run, view, tok, until, APP } = require('./lib.cjs');

const OUT = process.env.E2E_OUT || path.join(__dirname, 'out', 'gallery');
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok || !detail ? '' : `  →  ${detail}`}`); if (!ok) failed++; };

async function open(browser, token, code, viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); localStorage.setItem('cw.fullLibrary', '0'); } catch {} }, token);
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.log('[pageerror]', String(e).slice(0, 300)); failed++; });
  await page.goto(APP + '/#/' + code);
  await page.waitForSelector('[data-open-gallery]');
  return page;
}
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });
const cards = page => page.$$eval('.gallery .gallery-main [data-role-card]', els => els.map(e => e.dataset.roleCard));
const chip = (page, id) => page.locator(`.gallery [data-facet="${id}"]`);
const count = (deck, id) => deck.filter(x => x === id).length;

(async () => {
  const [ann, bo] = ['ann', 'bo'].map(tok);
  const { code } = await run('room.create', ann, undefined, { name: 'Ann' });
  await run('room.join', bo, undefined, { code, name: 'Bo' });
  await run('room.addBot', ann, code, {});
  console.log(`room ${code}`);
  const browser = await chromium.launch();

  console.log('\nthe host, on a desktop');
  const host = await open(browser, ann, code, { width: 1440, height: 960 }, { deviceScaleFactor: 2 });
  await host.locator('[data-open-gallery]').scrollIntoViewIfNeeded();
  await shot(host, '01-setup-entry');
  await host.click('[data-open-gallery]');
  await host.waitForSelector('.gallery');
  check('the gallery opens as an overlay with team tabs', await host.locator('.gallery [role="tab"]').count() >= 5);
  check('it shows the deck meter', await host.locator('[data-gallery-meter]').isVisible());
  const all = await cards(host);
  check('every card of the primary set is in the grid', all.length >= 14, String(all.length));
  await shot(host, '02-gallery-desktop');

  await host.click('.gallery [role="tab"]:has-text("Centaur")');
  const centaurs = await cards(host);
  check('the Centaur tab shows only Centaur-team cards', centaurs.length > 0 && centaurs.includes('sage') && !centaurs.includes('werewolf'));

  await chip(host, 'night:move').click();
  await chip(host, 'touches:own').click();
  const own = await cards(host);
  check('"Swaps · its own card" finds the Rustler and the Pickpocket, not the Sentry', own.includes('rustler') && own.includes('pickpocket') && !own.includes('sentry'), own.join(','));
  check('the summary says what is filtered', /swaps/i.test(await host.locator('.gallery-summary').innerText()));
  await shot(host, '03-filter-swaps-own');
  await host.click('.gallery-summary .link-btn');
  check('Clear brings the tab back', (await cards(host)).length === centaurs.length);

  await host.click('.gallery [role="tab"]:has-text("All")');
  await chip(host, 'nature:wolf').click();
  const wolves = await cards(host);
  check('"A Werewolf" finds the Werewolf and the Hollow Sage, not the Moonsage', wolves.includes('werewolf') && wolves.includes('hollowsage') && !wolves.includes('moonsage'), wolves.join(','));
  await host.click('.gallery .facet-foot .btn-quiet');
  await chip(host, 'day:vote').click();
  const more = host.locator('.gallery-more button');
  check('a filter with only extended matches offers them', await more.count() === 1 && /extended/.test(await more.innerText()));
  await more.click();
  check('and shows them: the Chiron gets extra votes', (await cards(host)).includes('chiron'));
  await host.click('.gallery .facet-foot .btn-quiet');
  await host.click('.gallery .library-toggle');

  const search = host.locator('.gallery .deck-search input');
  await search.fill('troublemaker');
  check('a One Night name finds our character, even in the extended library', (await cards(host)).join() === 'wrangler' && /Troublemaker/.test(await host.locator('.gallery-onu').innerText()), (await cards(host)).join());
  await host.click('[data-role-card="wrangler"]');
  check('and its details say how it differs', /Troublemaker/.test(await host.locator('.rolebook-detail .onu-name').innerText()));
  await search.fill('seer');
  await shot(host, '08-one-night-search');
  await search.fill('');

  console.log('\nadding to the deck');
  const before = (await view(ann, code)).settings.deck;
  const herder = host.locator('.gallery-item:has([data-role-card="herder"])');
  await herder.locator('[data-command="setup.addRole"]').click();
  const after = await until(async () => { const d = (await view(ann, code)).settings.deck; return d.length === before.length + 1 ? d : null; });
  check('+ under a card adds it to the deck', !!after && count(after, 'herder') === count(before, 'herder') + 1);
  await until(async () => (await host.locator('[data-gallery-meter] .meter-text b').innerText()) === String(before.length + 1), 5000);
  check('the meter follows', (await host.locator('[data-gallery-meter] .meter-text b').innerText()) === String(before.length + 1));
  await host.click('[data-role-card="herder"]');
  check('the detail pane has its own stepper', await host.locator('.gallery-detail-step [data-command="setup.removeRole"]').isVisible());
  check('and lists the card\'s traits in the facets\' words', /Sees: the centre/.test(await host.locator('.gallery-traits').innerText()));
  await shot(host, '04-added-herder');
  await host.locator('.gallery-detail-step [data-command="setup.removeRole"]').click();
  const back = await until(async () => { const d = (await view(ann, code)).settings.deck; return d.length === before.length ? d : null; });
  check('− in the detail takes it out again', !!back && count(back, 'herder') === count(before, 'herder'));
  await host.keyboard.press('Escape');
  check('Escape closes it', await host.locator('.gallery').count() === 0);

  console.log('\nthe host, on a phone');
  const phone = await open(browser, ann, code, { width: 390, height: 844 }, { deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  await phone.locator('[data-open-gallery]').scrollIntoViewIfNeeded();
  await phone.click('[data-open-gallery]');
  await phone.waitForSelector('.gallery');
  check('the facets are folded away', !(await phone.locator('.gallery-facets').isVisible()));
  check('nothing overflows sideways', await phone.evaluate(() => document.querySelector('.gallery').scrollWidth <= window.innerWidth + 1));
  await shot(phone, '05-phone-grid');
  await phone.click('.gallery-filter-toggle');
  check('Filters unfolds them', await phone.locator('.gallery-facets').isVisible());
  await chip(phone, 'night:copy').click();
  await shot(phone, '06-phone-filters');
  await phone.click('.gallery-facets-done');
  const copiers = await cards(phone);
  check('"Copies" leaves the copiers', copiers.includes('echo') && copiers.every(id => ['echo', 'gleaner'].includes(id)), copiers.join(','));
  await phone.click('[data-role-card="echo"]');
  check('a tap opens the card in place of the grid', await phone.locator('.gallery .rolebook-detail').isVisible() && !(await phone.locator('.gallery-main').isVisible()));
  await shot(phone, '07-phone-detail');
  await phone.click('.gallery-detail-step [data-command="setup.addRole"]');
  check('"Add to deck" adds it', !!(await until(async () => count((await view(ann, code)).settings.deck, 'echo') > count(before, 'echo'))));
  await phone.click('.gallery-back');
  check('Back returns to the grid', await phone.locator('.gallery-main').isVisible());

  console.log('\na guest');
  const guest = await open(browser, bo, code, { width: 1280, height: 860 });
  await guest.click('[data-open-gallery]');
  await guest.waitForSelector('.gallery');
  check('a guest sees no steppers', await guest.locator('.gallery [data-command="setup.addRole"]').count() === 0);
  check('but sees what is in the deck', await guest.locator('.gallery .rolebook-in').count() > 0);
  await shot(guest, '08-guest');

  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nall ok');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
