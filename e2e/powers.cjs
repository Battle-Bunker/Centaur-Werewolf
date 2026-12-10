/**
 * Browser check of three things that were built but only typechecked (change-requests CR-19): the command palette's
 * pages for a copier's night rules and for the Notary's sealed report, and the private "You were bitten" notice.
 * Against a local backend and `vite` (see docs/architecture.md):
 *   CONVEX_AGENT_MODE=anonymous npx convex dev   ·   npx vite --port 5173   ·   node e2e/powers.cjs
 * A fixed table of four: Ann (host) Echo, Bo Notary, Cy Biter, Di Sage; centre Centaur, Sentry, Counterfeiter.
 * By the palette alone, Ann copies Di's card, becomes the Sage, and writes the Sage's rule "as the Sage"; the clear page
 * lists that copied rule. Cy bites Di. At dawn Di (on a phone) is told she was bitten, and by whom; nobody else is.
 * Bo posts the sealed report through the palette (a role he saw, a second Enter to confirm, once only), the others see
 * it sealed with no name, and the result reveals the poster and the bitten player.
 * Screenshots go to E2E_OUT (default: e2e/out/powers).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { run, view, tok, until, APP } = require('./lib.cjs');

const OUT = process.env.E2E_OUT || path.join(__dirname, 'out', 'powers');
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok || !detail ? '' : `  →  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`); if (!ok) failed++; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** A target as the backend may store it (key order varies). */
const slots = ts => (ts ?? []).map(t => `${t.k}${t.i}`).join();
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });

async function open(browser, token, code, viewport, extra = {}) {
  const ctx = await browser.newContext({ viewport, ...extra });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  const page = await ctx.newPage();
  page.on('pageerror', e => { console.log('[pageerror]', String(e).slice(0, 300)); failed++; });
  await page.goto(APP + '/#/' + code);
  return page;
}
/** The palette's rows as "label · detail · why", and the trail of pages above the current one. */
const rows = page => page.locator('.pal .pal-row').evaluateAll(els => els.map(e => [e.querySelector('.pal-row-label')?.textContent, e.querySelector('.pal-row-detail')?.textContent, e.querySelector('.pal-row-why')?.textContent].filter(Boolean).join(' · ')));
const crumbs = page => page.locator('.pal .pal-crumb').allInnerTexts();
/** Open the palette and type a command's name; Enter runs the first row. */
async function palette(page, query) {
  if (!(await page.locator('.pal').count())) await page.keyboard.press('Control+k');
  await page.waitForSelector('#pal-in');
  await page.fill('#pal-in', query);
  await page.waitForTimeout(150);
}
async function enter(page) { await page.keyboard.press('Enter'); await page.waitForTimeout(250); }
const closed = page => page.waitForSelector('.pal', { state: 'detached', timeout: 5000 }).then(() => true, () => false);

(async () => {
  const [ann, bo, cy, di] = ['ann', 'bo', 'cy', 'di'].map(tok);
  const { code } = await run('room.create', ann, undefined, { name: 'Ann', playtest: true });
  for (const [t, name] of [[bo, 'Bo'], [cy, 'Cy'], [di, 'Di']]) await run('room.join', t, undefined, { code, name });
  const DECK = ['echo', 'notary', 'biter', 'sage', 'centaur', 'sentry', 'counterfeiter'];
  for (const role of (await view(ann, code)).settings.deck) await run('setup.removeRole', ann, code, { role });
  for (const role of DECK) await run('setup.addRole', ann, code, { role });
  const ids = (await view(ann, code)).players;
  await run('setup.fixDeal', ann, code, { seats: ['Ann', 'Bo', 'Cy', 'Di'].map(n => ids.find(p => p.name === n).id), cards: DECK, nightSeed: 7 });
  console.log(`room ${code}`);

  const browser = await chromium.launch();
  const host = await open(browser, ann, code, { width: 1280, height: 900 });
  const notary = await open(browser, bo, code, { width: 1280, height: 900 });
  const bitten = await open(browser, di, code, { width: 390, height: 844 }, { deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await run('game.start', ann, code);
  await host.waitForSelector('.plan');
  await host.waitForTimeout(2600); // the "Night falls" curtain

  console.log('\na copier\'s rules, by the palette');
  await palette(host, 'write a night rule');
  check('"Write a night rule" is offered at night', (await rows(host))[0]?.startsWith('Write a night rule'), await rows(host));
  await enter(host);
  check('before the copy, the page is the copier\'s own step: whose card to take', same(await crumbs(host), ['Take a role from a player']), await crumbs(host));
  const targets = await rows(host);
  check('it lists the other players, not Ann herself', targets.length === 3 && ['Bo', 'Cy', 'Di'].every((n, i) => targets[i].startsWith(`${n} (seat ${i + 1})`)), targets);
  await shot(host, '01-copy-target');
  await palette(host, 'Di');
  await enter(host);
  check('picking Di writes the rule and closes the palette', await closed(host));
  await until(async () => same((await view(ann, code)).context.adoptOpen, ['sage']), 5000);
  const mine0 = (await view(ann, code)).game.mine;
  check('the copy is made at once: Ann saw Di\'s card and became the Sage', mine0.journal.some(e => e.ev.kind === 'adopt' && e.ev.role === 'sage') && mine0.journal.some(e => e.ev.kind === 'look' && same(e.ev.roles, ['sage'])), mine0.journal.map(e => e.ev));

  await palette(host, 'write a night rule');
  await enter(host);
  check('after the copy, the page is the copied role\'s step, named "As the Sage"', same(await crumbs(host), ["As the Sage: Read a player's card"]), await crumbs(host));
  const sageTargets = await rows(host);
  check('with the Sage\'s legal targets: the other players', sageTargets.length === 3 && sageTargets.every(r => /^(Bo|Cy|Di) \(seat \d\)/.test(r)), sageTargets);
  await shot(host, '02-as-the-sage');
  await palette(host, 'Bo');
  await enter(host);
  check('picking Bo closes the palette', await closed(host));
  await until(async () => !!(await view(ann, code)).game.mine.adoptPlans?.sage?.read, 5000);
  const mine1 = (await view(ann, code)).game.mine;
  check('the rule is stored as the Sage\'s, not as one of Ann\'s own steps', mine1.adoptPlans.sage.read.otherwise.kind === 'pick' && slots(mine1.adoptPlans.sage.read.otherwise.targets) === 'p1' && !mine1.plan.read, mine1.adoptPlans);

  await palette(host, 'clear a night rule');
  await enter(host);
  const clears = await rows(host);
  check('"Clear a night rule" lists the copied rule as the Sage\'s', same(clears, ["If I become the Sage: Read a player's card"]), clears);
  await shot(host, '03-clear-copied');
  await host.keyboard.press('Escape');
  await host.keyboard.press('Escape');

  // The rest of the night by the backend: Bo reads Ann and Di; Cy looks at Di and bites; Di reads Cy.
  await run('night.planStep', bo, code, { step: 'read', plan: { branches: [], otherwise: { kind: 'pick', targets: [{ k: 'p', i: 0 }, { k: 'p', i: 3 }] } } });
  await run('night.planStep', cy, code, { step: 'sniff', plan: { branches: [], otherwise: { kind: 'pick', targets: [{ k: 'p', i: 3 }] } } });
  await run('night.planStep', cy, code, { step: 'bite', plan: { branches: [], otherwise: { kind: 'do' } } });
  await run('night.planStep', di, code, { step: 'read', plan: { branches: [], otherwise: { kind: 'pick', targets: [{ k: 'p', i: 2 }] } } });
  for (const t of [ann, bo, cy, di]) await run('night.ready', t, code, { ready: true });
  await until(async () => (await view(ann, code)).phase === 'day', 10000);
  const annDay = (await view(ann, code)).game.mine;
  check('the copied rule ran: Ann, as the Sage, read Bo\'s Notary', annDay.journal.some(e => e.ev.kind === 'look' && slots(e.ev.slots) === 'p1' && same(e.ev.roles, ['notary'])), annDay.journal.map(e => e.ev));

  console.log('\nthe bitten notice');
  await bitten.waitForSelector('.curtain-day', { timeout: 8000 }).catch(() => {});
  const curtain = await bitten.locator('.curtain-day').innerText().catch(() => '');
  check('Di\'s dawn curtain says she was bitten', /You were bitten\. Look at your panel\./.test(curtain), curtain);
  await bitten.waitForTimeout(2600);
  const notice = bitten.locator('.notice-bite');
  if (!(await notice.isVisible().catch(() => false))) {
    // On a phone the panel may be behind a tab: open it.
    const tab = bitten.getByText('Your day', { exact: true });
    if (await tab.count()) await tab.first().tap();
  }
  await notice.waitFor({ timeout: 5000 }).catch(() => {});
  const noticeText = await notice.innerText().catch(() => '');
  check('her panel carries the notice, naming the biter and what it means', /You were bitten/.test(noticeText) && /Cy bit you\./.test(noticeText) && /win only with the Werewolf team/.test(noticeText) && /You are not a Werewolf/.test(noticeText), noticeText);
  check('the notice fits a phone\'s width', await bitten.evaluate(() => { const n = document.querySelector('.notice-bite'); return !!n && n.getBoundingClientRect().right <= window.innerWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1; }));
  const card = await bitten.locator('text=you were bitten: you play for the Werewolf team').count();
  check('and the line about her card says she plays for the Werewolf team', card > 0);
  await notice.scrollIntoViewIfNeeded().catch(() => {});
  await shot(bitten, '04-bitten-phone');
  check('nobody else is told of a bite', await host.locator('.notice-bite').count() === 0 && await notary.locator('.notice-bite').count() === 0);
  check('Ann\'s notice is the copy\'s instead', /You became the Sage/.test(await host.locator('.notice-copy').innerText().catch(() => '')));

  console.log('\nthe Notary\'s report, by the palette');
  await palette(host, 'sealed report');
  const annReport = await rows(host);
  check('a player not dealt the Notary is not offered the command at all', annReport.every(r => !/sealed report/.test(r)), annReport);
  await host.keyboard.press('Escape');
  await notary.waitForTimeout(2600);
  await palette(notary, 'sealed report');
  await enter(notary);
  check('the page asks which role the report names', same(await crumbs(notary), ['Which role the report names']), await crumbs(notary));
  const named = await rows(notary);
  check('it offers the two roles the Notary saw, Echo (Ann\'s own face) and Sage', same(named, ['Echo · One of the two roles you saw', 'Sage · One of the two roles you saw']), named);
  check('each with its card art', await notary.locator('.pal .pal-row .pal-row-role').count() === 2);
  await palette(notary, 'Sage');
  await enter(notary);
  check('the first Enter only arms it, asking for a second', /↵ again to confirm/.test(await notary.locator('.pal').innerText()) && (await view(bo, code)).messages.every(m => !m.seal));
  await shot(notary, '05-report-confirm');
  await enter(notary);
  check('the second Enter posts it and closes the palette', await closed(notary));
  await until(async () => (await view(cy, code)).messages.some(m => m.seal === 'notary'), 5000);
  const seen = (await view(cy, code)).messages.find(m => m.seal === 'notary');
  check('the report is composed by the game: Ann and Di, and the Sage', seen?.text === "Sealed report: at night, at least one of Ann (seat 0)'s and Di (seat 3)'s cards was a Sage.", seen);
  check('and carries no name for anyone else until the game ends', seen && !seen.name && !/Bo/.test(JSON.stringify(seen)), seen);
  await host.getByRole('tab', { name: /Table talk/ }).click();
  await host.waitForSelector('.msg.is-sealed', { timeout: 5000 }).catch(() => {});
  const inChat = await host.locator('.msg.is-sealed').first().innerText().catch(() => '');
  check('Ann\'s table talk shows it sealed by the Notary, with the report and without Bo\'s name', /Sealed: the Notary/.test(inChat) && /at least one of Ann \(seat 0\)'s and Di \(seat 3\)'s cards was a Sage/.test(inChat) && !/\bBo\b/.test(inChat), inChat);
  await host.locator('.msg.is-sealed').first().scrollIntoViewIfNeeded().catch(() => {});
  await shot(host, '06-report-in-chat');
  await palette(notary, 'sealed report');
  const again = await rows(notary);
  check('the command is not offered a second time', again.every(r => !/^Post your sealed report$/.test(r)) && (again.length === 0 || again.some(r => /Post your sealed report · /.test(r))), again);
  await notary.keyboard.press('Escape');

  console.log('\nthe result');
  for (const t of [ann, bo, cy, di]) await run('day.ready', t, code, { ready: true });
  for (const [t, seat] of [[ann, 2], [bo, 2], [cy, 0], [di, 0]]) await run('day.vote', t, code, { seat });
  await host.waitForSelector('.result', { timeout: 15000 });
  await host.waitForTimeout(3000);
  const result = await host.locator('.result').innerText();
  check('the result names the bitten', /The bitten\. Di played for the Werewolf team/.test(result), result.slice(0, 400));
  check('and puts a Bitten chip on Di\'s seat, and only hers', await host.locator('.rs-bitten').count() === 1 && /^Di\b/.test(await host.locator('[data-result]', { has: host.locator('.rs-bitten') }).getAttribute('aria-label').catch(() => '')));
  const revealed = await host.locator('.reveals').innerText().catch(() => '');
  check('once the game ends, the report is revealed as Bo\'s, and genuine', /sealed as the Notary was posted by Bo/.test(revealed) && /the seal was genuine/.test(revealed), revealed);
  await shot(host, '07-result');

  await browser.close();
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
