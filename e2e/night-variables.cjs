/**
 * Browser check: a night step that uses what an earlier step will have told (shared/nightVars.ts), against a local
 * backend and `vite` (see e2e/night-order.cjs for how to start them): node e2e/night-variables.cjs
 * A Lure aims at the Phoenix it has yet to learn of, says what to do if there is none, and the night does it; a Biter
 * joins a condition on the pack to one on the card seen. Screenshots go to E2E_OUT (default: e2e/out/night-variables).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { run, view, tok, until, APP } = require('./lib.cjs');
const OUT = process.env.E2E_OUT || path.join(__dirname, 'out', 'night-variables');
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok || !detail ? '' : `  →  ${detail}`}`); if (!ok) failed++; };
const canon = x => JSON.stringify(x, (_k, y) => (y && typeof y === 'object' && !Array.isArray(y) ? Object.fromEntries(Object.entries(y).sort(([a], [b]) => (a < b ? -1 : 1))) : y));

(async () => {
  const names = ['Ann', 'Bo', 'Cy', 'Di', 'Ed'], toks = names.map(n => tok(n.toLowerCase()));
  const [ann, bo] = toks;
  const { code } = await run('room.create', ann, undefined, { name: 'Ann', playtest: true });
  for (let i = 1; i < 5; i++) await run('room.join', toks[i], undefined, { code, name: names[i] });
  const DECK = ['lure', 'biter', 'sage', 'phoenix', 'herder', 'werewolf', 'sentry', 'centaur'];
  for (const role of (await view(ann, code)).settings.deck) await run('setup.removeRole', ann, code, { role });
  for (const role of DECK) await run('setup.addRole', ann, code, { role });
  const ids = (await view(ann, code)).players;
  await run('setup.fixDeal', ann, code, { seats: names.map(n => ids.find(p => p.name === n).id), cards: DECK, nightSeed: 7 });
  await run('setup.setTimer', ann, code, { timer: 'dusk', seconds: 300 });
  await run('game.start', ann, code, {});

  const browser = await chromium.launch();
  const open = async (t, opts) => {
    const ctx = await browser.newContext({ deviceScaleFactor: 2, ...opts });
    await ctx.addInitScript(x => { try { localStorage.setItem('cw.token', x); } catch {} }, t);
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => { console.log('[pageerror]', String(e).slice(0, 300)); failed++; });
    await page.goto(APP + '/#/' + code);
    await page.waitForSelector('.plan .editor');
    return page;
  };
  const plan = async (t, step) => (await view(t, code)).game.mine.plan[step];
  const shot = async (page, name) => { await page.screenshot({ path: path.join(OUT, name + '.png') }); };

  console.log('\nthe Lure');
  const lure = await open(ann, { viewport: { width: 1280, height: 1700 } });
  const ed = lure.locator('.editor');
  check('the role to name waits for a card', await ed.locator('.name-pick').count() === 0);
  await ed.locator('.rule-else .target.is-learned', { hasText: 'The Phoenix' }).click();
  await ed.locator('.rule-else .name-pick').locator('.role-chip', { hasText: 'Werewolf' }).click();
  await until(async () => !!(await plan(ann, 'lure')), 5000);
  check('one click aims at the Phoenix', canon(await plan(ann, 'lure')) === canon({ branches: [], otherwise: { kind: 'pick', targets: [{ var: 'gather.phoenix' }], role: 'werewolf' } }), JSON.stringify(await plan(ann, 'lure')));
  await shot(lure, '01-lure-phoenix');
  check('with one Phoenix in the deck, nothing is said about several', await ed.getByText('If there are several').count() === 0);
  await ed.getByRole('button', { name: 'choose instead' }).click();
  const row = ed.locator('.rule').first();
  await row.locator('.targets').getByRole('button', { name: /You/ }).click();
  await row.locator('.name-pick').locator('.role-chip', { hasText: 'Sage' }).click();
  await until(async () => (await plan(ann, 'lure')).branches.length === 1, 5000);
  check('and says what to do if there is none', canon((await plan(ann, 'lure')).branches) === canon([{ when: [{ var: 'gather.phoenix', some: false }], decision: { kind: 'pick', targets: [{ k: 'p', i: 0 }], role: 'sage' } }]), JSON.stringify(await plan(ann, 'lure')));
  check('the note goes once that case has a rule', await ed.locator('.case-note').count() === 0);
  await lure.locator('.rule-if', { hasText: 'If' }).first().scrollIntoViewIfNeeded();
  await shot(lure, '02-lure-otherwise');
  check('the conditions are folded away', await ed.locator('.add-cond').count() === 0);
  await ed.getByRole('button', { name: 'Add another case' }).click();
  check('Kindlers are not offered: no other card in the deck is one', await ed.getByRole('button', { name: 'Fellow Kindlers…' }).count() === 0);
  await ed.locator('.add-cond').last().getByRole('button', { name: 'The Phoenix…' }).click();
  check('finished rules fold to one line each', await ed.locator('.rule-fold').count() === 2);
  await ed.locator('.rule-fold.rule-else').click();
  await ed.locator('.rule-else .name-pick').locator('.role-chip', { hasText: 'Biter' }).click();
  await until(async () => (await plan(ann, 'lure')).otherwise.role === 'biter', 5000);
  await lure.waitForTimeout(500);
  check('a condition with no decision yet stays while another rule changes', await ed.locator('.rule').count() === 3);
  await ed.locator('.rule-else .name-pick').locator('.role-chip', { hasText: 'Werewolf' }).click();
  await until(async () => (await plan(ann, 'lure')).otherwise.role === 'werewolf', 5000);
  await lure.reload(); await lure.waitForSelector('.plan .editor');
  check('the rules read back after a reload', await lure.locator('.editor .rule').count() === 2 && await lure.locator('.rule-else .target.is-learned.is-on').count() === 1);

  console.log('\nthe Biter, on a phone');
  const biter = await open(bo, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const bite = biter.locator('section.step', { hasText: 'Bite them?' });
  await biter.locator('section.step', { hasText: "Look at a player's true card" }).locator('.targets').getByRole('button', { name: /Cy/ }).tap();
  await bite.getByRole('button', { name: 'Depends on what I see' }).tap();
  await bite.locator('.add-cond').last().getByRole('button', { name: 'Centaur team' }).tap();
  await bite.locator('.rule').first().getByRole('button', { name: 'and…' }).tap();
  await bite.locator('.rule').first().getByRole('button', { name: 'The pack…' }).tap();
  await bite.locator('.cond').getByRole('button', { name: 'None', exact: true }).tap();
  await bite.locator('.rule').first().getByRole('button', { name: 'Bite', exact: true }).tap();
  await bite.locator('.rule-else').getByRole('button', { name: 'Let them be' }).tap();
  await until(async () => !!(await plan(bo, 'bite'))?.otherwise, 5000);
  const p = await plan(bo, 'bite');
  check('a condition on the card seen joins one on the pack', p?.branches.length === 1 && p.branches[0].roles.includes('sage') && canon(p.branches[0].when) === canon([{ var: 'pack.pack', some: false }]) && p.otherwise.kind === 'skip', JSON.stringify(p));
  check('the panel fits a phone\'s width', await biter.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await bite.screenshot({ path: path.join(OUT, '03-biter-phone.png') });

  console.log('\nthe night');
  await run('night.planStep', toks[2], code, { step: 'read', plan: { branches: [], otherwise: { kind: 'pick', targets: [{ k: 'p', i: 3 }] } } });
  for (const t of toks) await run('night.ready', t, code, { ready: true });
  await until(async () => (await view(ann, code)).phase === 'day', 8000);
  const journal = async t => (await view(t, code)).game.mine.journal.map(e => e.ev);
  const d = (await journal(ann)).find(e => e.kind === 'distort'), look = (await journal(toks[2])).find(e => e.kind === 'look'), b = (await journal(bo)).find(e => e.kind === 'bite');
  check('the Lure dressed the Phoenix as a Werewolf', d?.slot?.i === 3 && d.role === 'werewolf', JSON.stringify(d));
  check('so the Sage read a Werewolf there', look?.roles?.[0] === 'werewolf', JSON.stringify(look));
  check('the lone Biter bit the Sage', b?.seat === 2 && b.took, JSON.stringify(b));
  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nall ok');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
