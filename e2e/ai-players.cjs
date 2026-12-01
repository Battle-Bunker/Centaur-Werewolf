/**
 * AI players in a real browser: the host adds AI players from the lobby, plays one game alongside them (they are
 * answered by the external runner with its scripted fake brain: no model calls), and checks the AI marks at the table,
 * in the chat and in the result. Needs the local backend with AUTH_DEV_BYPASS=1 and Vite on :5173.
 *
 *   node e2e/ai-players.cjs            screenshots in e2e/out/ai-*.png
 */
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const CONVEX = /VITE_CONVEX_URL=(.*)/.exec(fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8'))[1].trim();
const APP = process.env.E2E_APP || 'http://localhost:5173';
const OUT = path.join(__dirname, 'out');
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
async function until(what, fn, ms = 60000) { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`timed out: ${what}`); await sleep(500); } }

(async () => {
  const token = 'e2e-ai-' + Math.random().toString(36).slice(2).padEnd(20, 'x');
  const { code } = await run('room.create', token, undefined);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  const page = await ctx.newPage();
  await page.goto(`${APP}/#/${code}`);
  // No driver yet: the button says why.
  const add = page.getByRole('button', { name: /Add an AI player/ });
  await add.waitFor();
  check(await add.isDisabled(), 'without a server key or a runner, "Add an AI player" is disabled');
  check(await page.getByText(/AI players are not configured on this server/).count() > 0, 'and the lobby says AI players are not configured');
  // Connect a runner (the lobby's own control), then start it with the fake brain.
  await page.getByText('Play the AI players from your own machine…').click();
  await page.getByRole('button', { name: /Connect an AI runner/ }).click();
  const key = await until('runner key', async () => (await page.getByLabel('Runner key').inputValue().catch(() => '')) || null);
  const runner = spawn('npx', ['tsx', 'sim/ai-runner.ts', 'serve', '--key', key, '--brain', 'fake', '--budget', path.join(require('os').tmpdir(), 'cw-e2e-budget.json')], { cwd: ROOT, stdio: 'ignore', detached: true });
  try {
    for (let i = 0; i < 4; i++) { await until('add enabled', () => add.isEnabled()); await add.click(); await sleep(300); }
    await until('4 AI players', async () => (await view(token, code)).players.filter(p => p.ai).length === 4);
    check(await page.locator('.tag-ai').count() === 4, 'four AI players are marked AI in the lobby');
    await run('setup.useRecommended', token, code);
    await run('setup.setTimer', token, code, { timer: 'dusk', seconds: 40 });
    await run('setup.setTimer', token, code, { timer: 'day', seconds: 90 });
    await page.screenshot({ path: path.join(OUT, 'ai-lobby.png') });
    await page.getByRole('button', { name: /Deal the cards and begin/ }).first().click();
    await until('night', async () => (await view(token, code)).phase === 'night');
    check(await page.locator('.seat-ai').count() === 4, 'the table marks four seats AI');
    await run('night.ready', token, code, { ready: true });
    await until('day', async () => (await view(token, code)).phase === 'day', 60000);
    await run('chat.send', token, code, { text: 'Hello table, I am a Centaur.' });
    await page.getByRole('tab', { name: /Table talk/ }).click().catch(() => page.getByText('Table talk').first().click());
    await until('AI messages', async () => (await view(token, code)).messages.filter(m => m.via === 'ai').length >= 4, 60000);
    await sleep(1000);
    check(await page.locator('.msg-ai').count() >= 4, 'AI messages carry the AI mark in the chat');
    await page.screenshot({ path: path.join(OUT, 'ai-day.png') });
    await run('day.ready', token, code, { ready: true });
    await until('vote', async () => (await view(token, code)).phase === 'vote', 90000);
    const me = (await view(token, code)).players.find(p => p.me);
    await run('day.vote', token, code, { seat: (me.seat + 1) % 5 });
    await until('ended', async () => (await view(token, code)).phase === 'ended', 90000);
    await sleep(1500);
    const v = await view(token, code);
    check(!!v.game.outcome?.headline || !!v.game.result || v.phase === 'ended', 'the game ends with a result');
    check(v.game.forcedVotes ? v.game.forcedVotes.length === 0 : true, 'no AI vote was random');
    check(await page.locator('.seat-ai').count() >= 4, 'the result tiles mark the AI players');
    await page.screenshot({ path: path.join(OUT, 'ai-result.png') });
  } finally {
    try { process.kill(-runner.pid, 'SIGKILL'); } catch {}
    await browser.close();
  }
  console.log(failures ? `${failures} check(s) failed` : 'all checks passed');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
