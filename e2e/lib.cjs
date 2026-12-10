/**
 * Shared helpers for the video end-to-end check (e2e/video.cjs): commands sent straight to the backend, browser seats
 * with a fake camera and microphone, a switch that makes one seat's network go silent, and readings of what each
 * seat's tile is showing.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const os = require('os');
const ROOT = path.resolve(__dirname, '..');
const CONVEX = /VITE_CONVEX_URL=(.*)/.exec(fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8'))[1].trim();
const APP = process.env.E2E_APP || 'http://localhost:5173';
/** The dev server's own origin, as a WebSocket URL (its hot-reload socket): whatever port E2E_APP names. */
const APP_WS = new URL(APP).origin.replace(/^http/, 'ws') + '/';
// A development user has no account to take a name from: for room.create and room.join, `name` is sent as `devName`.
async function run(id, token, code, args = {}) {
  const seating = (id === 'room.create' || id === 'room.join') && typeof args.name === 'string';
  const devName = seating ? args.name : undefined;
  if (seating) { args = { ...args }; delete args.name; }
  const r = await fetch(CONVEX + '/api/mutation', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: 'commands:run', args: { id, token, code, args, ...(devName ? { devName } : {}) }, format: 'json' }) });
  const j = await r.json();
  if (j.status !== 'success') throw new Error(id + ': ' + JSON.stringify(j.errorData ?? j.errorMessage));
  return j.value;
}
async function view(token, code) {
  const r = await fetch(CONVEX + '/api/query', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: 'rooms:view', args: { token, code }, format: 'json' }) });
  const j = await r.json();
  if (j.status !== 'success') throw new Error('view: ' + JSON.stringify(j.errorData ?? j.errorMessage));
  return j.value;
}
const tok = n => 'e2e-' + n + '-' + Math.random().toString(36).slice(2).padEnd(20, 'x');
/** A steady voice-band tone for the fake microphone, so "is speaking" does not hang on Chrome's once-a-second beep. */
function toneFile() {
  const file = path.join(os.tmpdir(), 'cw-e2e-tone.wav');
  const sr = 48000, n = sr * 4, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) { const t = i / sr; b.writeInt16LE(Math.round(8000 * (Math.sin(2 * Math.PI * 220 * t) + 0.5 * Math.sin(2 * Math.PI * 440 * t)) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 3 * t))), 44 + i * 2); }
  fs.writeFileSync(file, b);
  return file;
}
async function launch() {
  const extra = (process.env.E2E_CHROME_ARGS ?? '').split(' ').filter(Boolean);
  return chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-audio-capture=' + toneFile(), '--autoplay-policy=no-user-gesture-required', ...extra] });
}
async function seat(browser, token, code, opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport ?? { width: 1280, height: 800 }, deviceScaleFactor: opts.dsf ?? 1, permissions: ['camera', 'microphone'], ...(opts.context ?? {}) });
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, token);
  // A simulated camera, microphone and permission prompt for this seat (e2e/media-sim.cjs), instead of Chrome's fakes.
  if (opts.sim) await require('./media-sim.cjs').simulate(ctx, opts.sim);
  // Every toast the page shows, kept (they fade): window.__toasts.
  await ctx.addInitScript(() => {
    window.__toasts = [];
    new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.classList?.contains('toast')) window.__toasts.push(n.textContent); })
      .observe(document, { childList: true, subtree: true });
  });
  // E2E_TURN_BRIDGE=1: a sandbox with no UDP and an HTTPS gateway that breaks a browser's TURN-over-TLS (see turn-bridge.cjs).
  let bridge = null;
  if (process.env.E2E_TURN_BRIDGE) {
    const turnHost = new URL(process.env.LIVEKIT_URL).host.split('.')[0] + '.turn.livekit.cloud';
    bridge = await require('./turn-bridge.cjs').start({ turnHost, log: m => console.log(m) });
    await ctx.addInitScript(require('./turn-bridge.cjs').initScript, bridge.port);
  }
  // A switch that makes this seat's network go silent, as a dead Wi-Fi does: every WebSocket (the table, the call's
  // signalling) stops carrying anything in either direction without being closed, and new ones never open.
  const net = { dead: false };
  const page = await ctx.newPage();
  const sockets = new Set();
  // (Not the dev server's own hot-reload socket: losing that makes Vite reload the page.)
  await page.routeWebSocket(url => !String(url).startsWith(APP_WS), ws => {
    if (net.dead) return; // never answered
    const server = ws.connectToServer();
    const link = { ws, server, cut: false };
    sockets.add(link);
    ws.onMessage(m => { opts.tap?.('>', m); if (!link.cut) server.send(m); });
    server.onMessage(m => { opts.tap?.('<', m); if (!link.cut) ws.send(m); });
  });
  page.on('console', m => { if (m.type() === 'error' && !/WebSocket|net::ERR|Failed to load resource/.test(m.text())) console.log('[console]', m.text().slice(0, 200)); });
  page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 300)));
  page.on('framenavigated', f => { if (f === page.mainFrame()) page.__loads = (page.__loads ?? 0) + 1; });
  await page.goto(APP + '/#/' + code);
  // The lobby is a page of tabs (setup, talk, table): the seats and their cameras are on the table's tab.
  await page.waitForSelector('.lobby-tabs, .table .seat');
  if (await page.locator('#lobby-tab-table').count()) await page.click('#lobby-tab-table');
  await page.waitForSelector('.table .seat');
  // Going dead silences the sockets that are open; they never carry anything again. Coming back, they are closed
  // (as a returning network resets stale connections), so the page reconnects from scratch.
  const drop = dead => {
    net.dead = dead; bridge?.setDead(dead);
    for (const l of sockets) { if (dead) l.cut = true; else if (l.cut) { sockets.delete(l); void l.ws.close().catch(() => {}); void l.server.close().catch(() => {}); } }
  };
  return { ctx, page, token, drop, bridge };
}
/** For each seat tile: name, video state, whether frames are advancing. */
async function tiles(page, ms = 700) {
  const read = () => page.evaluate(() => [...document.querySelectorAll('.seat')].map(s => {
    const v = s.querySelector('.seat-video'), el = v?.querySelector('video'), c = v?.querySelector('canvas');
    let lit = null;
    if (c && !c.hidden && c.width) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let sum = 0; for (let i = 0; i < d.length; i += 4 * 97) sum += d[i] + d[i + 1] + d[i + 2]; lit = sum > 0; }
    return { name: s.querySelector('.seat-name')?.textContent, state: v?.dataset.video ?? 'off', t: el ? el.getVideoPlaybackQuality().totalVideoFrames : null, w: el?.videoWidth ?? 0, paused: el?.paused ?? null, stillLit: lit, offline: s.classList.contains('is-offline'), talking: s.classList.contains('is-talking') };
  }));
  const a = await read(); await page.waitForTimeout(ms); const b = await read();
  return b.map((x, i) => ({ name: x.name, state: x.state, playing: x.t !== null && a[i] && x.t > a[i].t, w: x.w, stillLit: x.stillLit, offline: x.offline, talking: x.talking }));
}
const fmt = ts => ts.map(t => `${t.name}:${t.state}${t.playing ? '▶' : ''}${t.stillLit ? '❄' : ''}${t.offline ? '(offline)' : ''}${t.talking ? '♪' : ''}`).join('  ');
async function until(fn, ms = 20000, step = 300) { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await fn(); if (last) return last; await new Promise(r => setTimeout(r, step)); } return null; }
module.exports = { run, view, tok, launch, seat, tiles, fmt, until, APP, CONVEX };
