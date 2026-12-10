/**
 * Browser check of long display names (docs/auth.md): a table of people with long names, through every phase, at a
 * desktop's and a phone's width. A name may wrap or be cut short with "…", but the page never scrolls sideways, a
 * name never spills out of its box, and the whole name is there on hover (a title).
 *   node e2e/names.cjs            needs a local backend with AUTH_DEV_BYPASS=1 and Vite (E2E_SHOTS=<dir> writes screenshots)
 */
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const CONVEX = /VITE_CONVEX_URL=(.*)/.exec(fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8'))[1].trim();
const APP = process.env.E2E_APP || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS;
let failed = 0;
const check = (what, ok, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `\n       ${detail}` : ''}`); if (!ok) failed++; };
async function call(kind, fn, args) {
  const r = await fetch(`${CONVEX}/api/${kind}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: fn, args, format: 'json' }) });
  const j = await r.json();
  if (j.status !== 'success') throw new Error(String(j.errorData ?? j.errorMessage));
  return j.value;
}
// A development user has no account: `devName` stands in for the account's display name.
const run = (id, token, code, args = {}, devName) => call('mutation', 'commands:run', { id, token, ...(code ? { code } : {}), args, ...(devName ? { devName } : {}) });
const view = (token, code) => call('query', 'rooms:view', { code, token });
const until = async (fn, ms = 60000, step = 400) => { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await fn(); if (last) return last; await new Promise(r => setTimeout(r, step)); } return null; };
const NAMES = ['Dr. María-José Carreño Quiñones de la Vega', 'Bartholomew Maximilian Featherstonehaugh-Cholmondeley', 'Wolfeschlegelsteinhausenbergerdorff', 'Sam Kim', 'Sam Kim'];
const tok = i => `names-${i}-` + Math.random().toString(36).slice(2).padEnd(20, 'x');

/** Names that spill out of their box, or boxes wider than the page. */
const problems = page => page.evaluate(names => {
  const out = [];
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`the page scrolls sideways (${document.documentElement.scrollWidth} > ${innerWidth})`);
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const name = names.find(x => n.textContent.includes(x));
    if (!name) continue;
    const el = n.parentElement, r = el.getBoundingClientRect();
    if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
    const titled = !!el.closest('[title]')?.getAttribute('title')?.includes(name) || !!el.closest('[aria-label]')?.getAttribute('aria-label')?.includes(name);
    // Cut off by an enclosing box that itself fits the page (a chip that ends in "…"): fine if the whole name is in a title.
    let cutBy = null;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) if (getComputedStyle(a).overflowX !== 'visible' && a.getBoundingClientRect().right <= innerWidth + 1) { const ar = a.getBoundingClientRect(); if (r.right > ar.right + 1) cutBy = a; break; }
    if (cutBy && !titled) out.push(`"${name.slice(0, 18)}…" is cut short by .${cutBy.className} with no title carrying the whole name`);
    if (!cutBy && (r.right > innerWidth + 1 || r.left < -1)) out.push(`"${name.slice(0, 18)}…" in <${el.tagName.toLowerCase()} class="${el.className}"> runs off the page (${Math.round(r.left)}..${Math.round(r.right)}) inside .${el.parentElement.className}`);
    // Cut short with an ellipsis: the whole name must then be on the element or an ancestor as a title.
    const clipped = el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflow !== 'visible';
    if (clipped && !titled) out.push(`"${name.slice(0, 18)}…" is cut short in <${el.tagName.toLowerCase()} class="${el.className}"> with no title carrying the whole name`);
    if (cutBy) continue;
    // Not clipped and not wrapped inside its own box: it must not stick out of a clipping ancestor.
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a);
      if (s.overflowX === 'visible') continue;
      const ar = a.getBoundingClientRect();
      if (!clipped && (r.right > ar.right + 2 || r.left < ar.left - 2) && a.scrollWidth <= a.clientWidth + 1) out.push(`"${name.slice(0, 18)}…" in .${el.className} sticks out of .${a.className}`);
      break;
    }
  }
  return [...new Set(out)];
}, NAMES);

(async () => {
  const status = await call('query', 'identity:status', {});
  if (!status.devBypass) { console.log('This check needs a local backend with AUTH_DEV_BYPASS=1 (docs/auth.md).'); process.exit(2); }
  const toks = NAMES.map((_, i) => tok(i));
  const { code } = await run('room.create', toks[0], undefined, { playtest: true }, NAMES[0]);
  for (let i = 1; i < NAMES.length; i++) await run('room.join', toks[i], undefined, { code }, NAMES[i]);
  const lobby = await view(toks[0], code);
  check('everyone sits under their whole name; the second identical name got a number', JSON.stringify(lobby.players.map(p => p.name)) === JSON.stringify([...NAMES.slice(0, 4), 'Sam Kim 2']), lobby.players.map(p => p.name).join(' | '));
  for (const [timer, seconds] of [['dusk', 25], ['day', 120], ['vote', 60]]) await run('setup.setTimer', toks[0], code, { timer, seconds });

  const browser = await chromium.launch();
  const sizes = { desktop: { width: 1280, height: 800 }, phone: { width: 390, height: 780 } };
  const pages = {};
  for (const [k, viewport] of Object.entries(sizes)) {
    const who = k === 'desktop' ? 0 : 1;
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
    await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, toks[who]);
    const page = await ctx.newPage();
    page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 200)));
    await page.goto(`${APP}/#/${code}`);
    await page.waitForSelector('.lobby .setup, .table .seat');
    pages[k] = page;
  }
  const look = async (phase, wait = 900) => {
    for (const [k, page] of Object.entries(pages)) {
      await page.waitForTimeout(wait);
      const p = await problems(page);
      // How many places on the page show a long name (seats, the panel's pickers, timeline and logs, chat).
      const places = await page.evaluate(names => { let n = 0; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) if (names.some(x => t.textContent.includes(x))) n++; return n; }, NAMES.slice(0, 3));
      check(`${phase}, ${k}: long names fit (${places} places)`, p.length === 0 && places > 0, p.join('\n       '));
      if (SHOTS) {
        await page.screenshot({ path: path.join(SHOTS, `names-${phase}-${k}.png`) });
        // And the side panel, scrolled to the last place a long name appears (pickers, the timeline, the result's log).
        await page.evaluate(names => { let last = null; const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let t = w.nextNode(); t; t = w.nextNode()) if (names.some(x => t.textContent.includes(x)) && !t.parentElement.closest('.seat')) last = t.parentElement; last?.scrollIntoView({ block: 'center' }); }, NAMES.slice(0, 3));
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(SHOTS, `names-${phase}-${k}-panel.png`) });
      }
    }
  };
  await look('lobby');
  await run('preset.load', toks[0], code, { preset: 'builtin:recommended' });
  await run('game.start', toks[0], code);
  await until(async () => (await view(toks[0], code)).phase === 'night');
  await look('night', 5000);
  await until(async () => (await view(toks[0], code)).phase === 'day', 180000);
  for (const i of [0, 1, 2, 4]) await run('chat.send', toks[i], code, { text: `An opening word from seat ${i}, long enough to wrap onto a second line at a phone's width.` }).catch(() => {});
  await run('chat.send', toks[2], code, { text: 'And a second message, after the opening.' }).catch(() => {});
  for (const k of Object.keys(pages)) { const tab = pages[k].getByRole('tab', { name: /chat/i }); if (await tab.count()) await tab.first().click().catch(() => {}); }
  await look('day-chat');
  for (const t of toks) await run('day.ready', t, code, { ready: true }).catch(() => {});
  await until(async () => (await view(toks[0], code)).phase === 'vote', 150000);
  const seats = (await view(toks[0], code)).players;
  await run('day.vote', toks[1], code, { seat: seats.find(p => p.name === NAMES[0]).seat });
  for (const k of Object.keys(pages)) { const tab = pages[k].getByRole('tab', { name: /mine|you|role/i }); if (await tab.count()) await tab.first().click().catch(() => {}); }
  await look('vote');
  for (const [i, t] of toks.entries()) if (i !== 1) await run('day.vote', t, code, { seat: seats.find(p => p.name === (i === 0 ? NAMES[1] : NAMES[0])).seat }).catch(() => {});
  await until(async () => (await view(toks[0], code)).phase === 'ended', 90000);
  await look('result', 7000);
  await browser.close();
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
