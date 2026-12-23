/**
 * Browser check of the countdown to the vote and the switch to voting. Against a local backend and `vite`:
 *   CONVEX_AGENT_MODE=anonymous npx convex dev   ·   npx vite --port 5173   ·   node e2e/vote-clock.cjs
 * A table of four, two of them in browsers: Ann at a desk, Bo on a phone. It follows one discussion of 75 seconds down
 * to zero and through a 20-second vote: what the band shows, that it grows and heats up, the sounds asked for and how
 * loud they really come out, the crimson theme, and that Ann's clock calms down once she has voted while Bo's does
 * not. Screenshots go to E2E_OUT (default: e2e/out/vote-clock).
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { run, view, tok, until, APP } = require('./lib.cjs');

const OUT = process.env.E2E_OUT || path.join(__dirname, 'out', 'vote-clock');
fs.mkdirSync(OUT, { recursive: true });
let failed = 0;
const check = (name, ok, detail = '') => { console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${ok || !detail ? '' : `  →  ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`); if (!ok) failed++; };
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name + '.png') });

/** In the page: the cues asked for, and the loudest sample that reached the speakers during each. */
function listen() {
  window.__cues = [];
  addEventListener('cw-cue', e => window.__cues.push({ ...e.detail, peak: 0 }));
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (to, ...rest) {
    if (to instanceof AudioDestinationNode && !this.__tapped) {
      this.__tapped = true;
      const tap = this.context.createAnalyser(), buf = new Float32Array(2048);
      connect.call(this, tap);
      setInterval(() => { tap.getFloatTimeDomainData(buf); const c = window.__cues.at(-1); if (c) c.peak = Math.max(c.peak, ...buf.map(Math.abs)); }, 20);
    }
    return connect.call(this, to, ...rest);
  };
}
async function open(browser, token, code, extra) {
  const ctx = await browser.newContext(extra);
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  await ctx.addInitScript(listen);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => { console.log('[pageerror]', String(e).slice(0, 300)); failed++; });
  await page.goto(APP + '/#/' + code);
  return page;
}
const read = page => page.evaluate(() => {
  const b = document.querySelector('.vote-clock'); if (!b) return null;
  const t = b.querySelector('.vote-clock-time'), box = b.getBoundingClientRect();
  const fits = [t, b.querySelector('.vote-clock-words')].every(e => { const r = e.getBoundingClientRect(); return r.left >= box.left - 1 && r.right <= box.right + 1; });
  return { stage: b.dataset.stage, words: b.querySelector('.vote-clock-words').innerText, time: t.textContent, height: box.height, size: parseFloat(getComputedStyle(t).fontSize), colour: getComputedStyle(b).backgroundColor, fits,
    theme: document.documentElement.dataset.theme, paper: getComputedStyle(document.body).backgroundColor, big: document.querySelector('.vote-count')?.textContent ?? null, title: document.title };
});

(async () => {
  const [ann, bo, cy, di] = ['ann', 'bo', 'cy', 'di'].map(tok);
  const { code } = await run('room.create', ann, undefined, { name: 'Ann', playtest: true });
  for (const [t, name] of [[bo, 'Bo'], [cy, 'Cy'], [di, 'Di']]) await run('room.join', t, undefined, { code, name });
  await run('setup.useRecommended', ann, code);
  await run('setup.setTimer', ann, code, { timer: 'day', seconds: 75 });
  await run('setup.setTimer', ann, code, { timer: 'vote', seconds: 20 });
  console.log(`room ${code}`);
  const browser = await chromium.launch();
  const desk = await open(browser, ann, code, { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const phone = await open(browser, bo, code, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await run('game.start', ann, code);
  await desk.waitForSelector('.plan'); await phone.waitForSelector('.plan');
  check('no countdown to the vote at night', (await read(desk)) === null);
  // One click anywhere: from then on the browser lets the page make sound.
  await desk.mouse.click(640, 5); await phone.mouse.click(195, 5);
  for (const t of [ann, bo, cy, di]) await run('night.ready', t, code, { ready: true });
  await until(async () => (await view(ann, code)).phase === 'day', 10000);
  const ends = (await view(ann, code)).game.dayEndsAt;
  const at = async secs => { await desk.waitForTimeout(Math.max(0, ends - secs * 1000 - Date.now())); };

  console.log('\nthe discussion');
  await at(66);
  const calm = await read(desk);
  check('over a minute left: a calm clock', calm.stage === 'calm' && /^1:0[67]$/.test(calm.time) && /until the vote/.test(calm.words), calm);
  await shot(desk, '01-calm'); await shot(phone, '01-calm-phone');
  const samples = [];
  for (const [s, name] of [[57, '02-final-minute'], [28, '03-half'], [13, '04-nearly']]) { await at(s); samples.push(await read(desk)); await shot(desk, name); if (s !== 28) await shot(phone, name + '-phone'); }
  check('in the final minute the band is taller than before', samples[0].height > calm.height + 20, [calm.height, samples[0].height]);
  check('and its digits only grow', samples.every((x, i) => x.size > (i ? samples[i - 1].size : calm.size)), samples.map(x => x.size));
  check('and its colour changes all the way down', new Set([calm, ...samples].map(x => x.colour)).size === 4, samples.map(x => x.colour));
  check('the tab\'s title counts down', /^0:1\d to the vote/.test(samples[2].title), samples[2].title);
  await at(5.7);
  const lastS = await read(desk);
  check('the last ten seconds are counted across the table', lastS.stage === 'last' && lastS.big === '6', lastS);
  await Promise.all([shot(desk, '05-last-seconds'), shot(phone, '05-last-seconds-phone')]);

  console.log('\nthe vote opens');
  await desk.waitForSelector('.curtain-vote', { timeout: 12000 });
  await desk.waitForTimeout(450);
  const curtain = await desk.locator('.curtain-vote').innerText();
  await Promise.all([shot(desk, '06-vote-now'), shot(phone, '06-vote-now-phone')]);
  check('a full-screen "Vote now"', /vote now/i.test(curtain), curtain);
  await desk.waitForSelector('.curtain-vote', { state: 'detached' });
  await desk.waitForTimeout(300);
  const v = await read(desk);
  check('the whole app changes colour', v.theme === 'vote' && v.paper !== calm.paper, [calm.paper, v.paper]);
  check('the band says to vote', v.stage === 'vote' && /vote now/i.test(v.words) && /^VOTE NOW/.test(v.title), v);
  await Promise.all([shot(desk, '07-voting'), shot(phone, '07-voting-phone')]);
  await desk.locator('button.seat', { hasText: 'Cy' }).click();
  await until(async () => (await read(desk)).stage === 'cast', 4000);
  const cast = await read(desk);
  check('having voted, the clock is calm and says for whom', cast.stage === 'cast' && /You vote for Cy/.test(cast.words), cast);
  await desk.waitForTimeout(500);
  await shot(desk, '08-voted');
  const voteEnds = (await view(ann, code)).game.voteEndsAt;
  await desk.waitForTimeout(Math.max(0, voteEnds - 3700 - Date.now()));
  const late = await read(phone), calmAnn = await read(desk);
  check('someone who has not voted is counted down across the table; someone who has is not', late.big === '4' && calmAnn.big === null, [late.big, calmAnn.big]);
  check('the words fit the band on a phone', late.fits, late);
  await shot(phone, '09-vote-closing-phone');

  console.log('\nafter the vote');
  await until(async () => (await view(ann, code)).phase === 'ended', 10000);
  await desk.waitForTimeout(500);
  const theme = await desk.evaluate(() => document.documentElement.dataset.theme);
  check('the colours go back with the result', theme === 'day' && (await read(desk)) === null, theme);

  const heard = await desk.evaluate(() => window.__cues), phoneHeard = await phone.evaluate(() => window.__cues);
  const names = l => l.map(c => c.cue + (c.secs || '')).join(' ');
  const ticks = Array.from({ length: 10 }, (_, i) => `tick${10 - i}`).join(' ');
  check('Ann heard the minute, the half, ten ticks and the vote', names(heard) === `minute60 half30 ${ticks} vote`, names(heard));
  check('Bo, who did not vote, was ticked at to the end', names(phoneHeard) === `minute60 half30 ${ticks} vote ${ticks}`, names(phoneHeard));
  const peak = n => Math.max(...heard.filter(c => c.cue === n).map(c => c.peak));
  console.log(`       loudest sample: minute ${peak('minute').toFixed(2)}, half ${peak('half').toFixed(2)}, ticks ${peak('tick').toFixed(2)}, vote ${peak('vote').toFixed(2)}`);
  check('every sound really came out, and the vote is the loudest, without clipping', heard.every(c => c.peak > .05 && c.peak <= 1) && peak('vote') > .5 && peak('vote') >= Math.max(peak('minute'), peak('half'), peak('tick')), heard);

  await browser.close();
  console.log(failed ? `\n${failed} FAILED` : '\nall passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
