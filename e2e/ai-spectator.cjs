/**
 * An all-AI table watched by a spectator: the host sits out, connects an external runner, adds five AI players and
 * starts the game, then watches it to the end. Screenshots of each phase as the spectator sees it.
 * Needs the local backend with AUTH_DEV_BYPASS=1 and Vite on :5173.
 *
 *   node e2e/ai-spectator.cjs                 the scripted fake brain (no model calls)
 *   AI_BRAIN=claude node e2e/ai-spectator.cjs real players; every call is counted by the simulation budget meter
 * Screenshots in e2e/out/spectator-*.png
 */
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const CONVEX = /VITE_CONVEX_URL=(.*)/.exec(fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8'))[1].trim();
const APP = process.env.E2E_APP || 'http://localhost:5173';
const OUT = path.join(__dirname, 'out');
const BRAIN = process.env.AI_BRAIN || 'fake';
const BUDGET = BRAIN === 'fake' ? path.join(require('os').tmpdir(), 'cw-e2e-budget.json') : path.join(ROOT, 'docs/research/ai-players/budget.json');
fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function call(kind, pathName, args) {
  const r = await fetch(`${CONVEX}/api/${kind}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: pathName, args, format: 'json' }) });
  const j = await r.json();
  if (j.status !== 'success') throw new Error(`${pathName}: ${JSON.stringify(j.errorData ?? j.errorMessage)}`);
  return j.value;
}
const run = (id, token, code, args = {}) => call('mutation', 'commands:run', { id, token, code, args, ...(id === 'room.create' ? { devName: 'Hana' } : {}) });
const view = (token, code) => call('query', 'rooms:view', { token, code });
let failures = 0;
const check = (ok, what) => { console.log(`${ok ? '  ok  ' : '  FAIL'} ${what}`); if (!ok) failures++; };
async function until(what, fn, ms = 60000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(1000); } }

(async () => {
  const token = 'e2e-spec-' + Math.random().toString(36).slice(2).padEnd(20, 'x');
  const { code } = await run('room.create', token, undefined);
  await run('room.sitOut', token, code, { out: true });
  const { key } = await run('ai.connectRunner', token, code);
  const runner = spawn('npx', ['tsx', 'sim/ai-runner.ts', 'serve', '--key', key, '--brain', BRAIN, '--budget', BUDGET], { cwd: ROOT, stdio: ['ignore', fs.openSync(path.join(OUT, 'spectator-runner.log'), 'w'), 'inherit'], detached: true, env: { ...process.env, FORCE_PROMPT_CACHING_5M: '1' } });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  const page = await ctx.newPage();
  try {
    for (let i = 0; i < 5; i++) await run('room.addAI', token, code);
    await run('setup.useRecommended', token, code);
    await run('setup.setTimer', token, code, { timer: 'day', seconds: 240 });
    await page.goto(`${APP}/#/${code}`);
    await sleep(2500);
    await page.screenshot({ path: path.join(OUT, 'spectator-lobby.png') });
    await run('game.start', token, code);
    await until('day', async () => (await view(token, code)).phase === 'day', 120000);
    const v0 = await view(token, code);
    check(!v0.players.find(p => p.me)?.seat && v0.players.filter(p => p.ai).length === 5, 'the host watches five AI seats without a seat of their own');
    await page.getByRole('tab', { name: /Table talk/ }).click().catch(() => page.getByText('Table talk').first().click().catch(() => {}));
    await until('talk', async () => (await view(token, code)).messages.filter(m => m.via === 'ai').length >= 5, 180000);
    await sleep(2000);
    await page.screenshot({ path: path.join(OUT, 'spectator-day.png') });
    await until('vote', async () => ['vote', 'ended'].includes((await view(token, code)).phase), 400000);
    await sleep(1500);
    await page.screenshot({ path: path.join(OUT, 'spectator-vote.png') });
    await until('ended', async () => (await view(token, code)).phase === 'ended', 180000);
    await sleep(9000); // the result page turns the cards over one seat at a time
    const v = await view(token, code);
    check(v.phase === 'ended', 'the all-AI game ends with a result');
    check(!(v.game.forcedVotes ?? []).length, 'no AI vote was random');
    await page.screenshot({ path: path.join(OUT, 'spectator-result.png'), fullPage: true });
  } finally {
    try { process.kill(-runner.pid, 'SIGKILL'); } catch {}
    await browser.close();
  }
  console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
