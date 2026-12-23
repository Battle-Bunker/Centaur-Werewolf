/**
 * End-to-end check of the video call against the local backend and the real LiveKit project.
 * Three browsers with fake cameras and microphones sit at one play-test table (Ann is dealt the Hush).
 *
 * Needs: the backend (`CONVEX_AGENT_MODE=anonymous npx convex dev`, with the three LIVEKIT_* variables set on it), the app
 * (`npx vite`), and LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET in this process's environment (it asks LiveKit's own
 * API what the server holds). Then: `npm run e2e:video`. Screenshots go to e2e/out/ (E2E_OUT), at E2E_DSF pixels per
 * point. E2E_TURN_BRIDGE=1 is for a sandbox with no UDP (see e2e/turn-bridge.cjs); an ordinary network needs nothing.
 */
const crypto = require('crypto');
const { run, view, tok, launch, seat, tiles, fmt, until, APP } = require('./lib.cjs');
const OUT = process.env.E2E_OUT || __dirname + '/out';
require('fs').mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const all = (ts, f) => ts.every(f);

// LiveKit's RoomService, asked directly: what the SERVER holds, not what a page shows.
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
function serverToken(room) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ iss: process.env.LIVEKIT_API_KEY, sub: 'e2e', nbf: now - 10, exp: now + 60, video: { room, roomAdmin: true, roomList: true } });
  return body + '.' + crypto.createHmac('sha256', process.env.LIVEKIT_API_SECRET).update(body).digest('base64url');
}
async function participants(room) {
  const r = await fetch(process.env.LIVEKIT_URL.replace(/^ws/, 'http') + '/twirp/livekit.RoomService/ListParticipants', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + serverToken(room) }, body: JSON.stringify({ room }) });
  if (!r.ok) throw new Error('ListParticipants ' + r.status);
  return ((await r.json()).participants ?? []).map(p => ({ name: p.name, identity: p.identity, perm: (q => ({ pub: !!(q.can_publish ?? q.canPublish), sub: !!(q.can_subscribe ?? q.canSubscribe), sources: q.can_publish_sources ?? q.canPublishSources ?? [] }))(p.permission ?? {}), tracks: (p.tracks ?? []).map(t => `${t.source}${t.muted ? '(muted)' : ''}`) }));
}
const perms = ps => ps.map(p => `${p.name}[pub=${p.perm.pub}${p.perm.sources.length ? ':' + p.perm.sources.join('+') : ''} sub=${p.perm.sub} tracks=${p.tracks.join('+') || 'none'}]`).join(' ');

/** In the page: sample one seat's tile five times a second and keep its changes, to compare timelines afterwards. */
async function watch(page, name) {
  await page.evaluate(name => {
    const key = '__tl_' + name; clearInterval(window['__stop_' + name]); window[key] = []; let prev = '', last = -1; const moved = [];
    window['__stop_' + name] = setInterval(() => {
      const s = [...document.querySelectorAll('.seat')].find(x => x.querySelector('.seat-name')?.textContent === name); if (!s) return;
      const v = s.querySelector('.seat-video'), el = v?.querySelector('video'), t = performance.now();
      const frames = el ? el.getVideoPlaybackQuality().totalVideoFrames : -1;
      if (el && frames !== last) { last = frames; moved.push(t); }
      while (moved.length && t - moved[0] > 1000) moved.shift();
      // "Live" means frames keep arriving (three samples in the last second), not one stray frame.
      const state = !v ? 'avatar' : v.dataset.video === 'held' || moved.length < 3 ? 'frozen picture' : 'live picture';
      const now = `${state}${s.classList.contains('is-offline') ? ' + OFFLINE overlay' : ''}${document.querySelector('.offline') ? ' | page says Reconnecting' : ''}`;
      if (now !== prev) { prev = now; window[key].push([Date.now(), now]); }
    }, 200);
  }, name);
}
const timeline = async (page, name, t0) => (await page.evaluate(name => window['__tl_' + name], name)).filter(([t]) => t >= t0 - 400).map(([t, s]) => `+${((t - t0) / 1000).toFixed(1)}s ${s}`);
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

(async () => {
  const CUT = 20;
  const [A, B, C] = [tok('a'), tok('b'), tok('c')];
  const { code } = await run('room.create', A, undefined, { name: 'Ann', playtest: true });
  await run('room.join', B, undefined, { code, name: 'Bo' });
  await run('room.join', C, undefined, { code, name: 'Cy' });
  const deck = ['hush', 'centaur', 'centaur', 'werewolf', 'sentry', 'centaur'];
  const v0 = await view(A, code);
  for (const r of v0.settings.deck) await run('setup.removeRole', A, code, { role: r });
  for (const r of deck) await run('setup.addRole', A, code, { role: r });
  await run('setup.setTimer', A, code, { timer: 'dusk', seconds: 4 });
  await run('setup.setTimer', A, code, { timer: 'dusk', seconds: 2 });
  await run('setup.setRule', A, code, { rule: 'cutSeconds', value: CUT });
  await run('setup.fixDeal', A, code, { seats: v0.players.map(p => p.id), cards: deck });

  const browser = await launch();
  const dsf = +(process.env.E2E_DSF || 1);
  const a = await seat(browser, A, code, { dsf }), b = await seat(browser, B, code, { dsf }), c = await seat(browser, C, code, { dsf });
  const pages = [a.page, b.page, c.page];
  const everyone = async () => Promise.all(pages.map(p => tiles(p)));
  await shot(a.page, '01-lobby-before-joining');
  check('no camera before joining (explicit join only)', all((await everyone()).flat(), t => t.state === 'off'));

  // ── join ──
  for (const p of pages) await p.click('[data-command="media.join"]');
  let ok = await until(async () => { const e = await everyone(); return all(e.flat(), t => t.state === 'live' && t.playing) ? e : null; }, 40000);
  check('all three join; every page shows all three tiles playing', ok, ok ? '' : (await everyone()).map(fmt).join(' / '));
  const ticket = await run('media.join', A, code);
  const room = ticket.room;
  console.log('      LiveKit says:', perms(await participants(room)));
  await shot(a.page, '02-lobby-live');

  // ── a full table, and a phone ──
  for (let i = 0; i < 5; i++) await run('room.addBot', A, code);
  await sleep(1500);
  // Within a few seconds (one 0.7 s sample can land on a moment's stall without a GPU).
  const crowd = (await until(async () => { const t = await tiles(a.page); return t.filter(x => x.state === 'live' && x.playing).length === 3 ? t : null; }, 6000)) ?? await tiles(a.page);
  check('eight seats: the three people are live, the five bots stay avatars', crowd.filter(t => t.state === 'live' && t.playing).length === 3 && crowd.filter(t => t.state === 'off').length === 5, fmt(crowd));
  await shot(a.page, '02b-eight-seats');
  await c.page.setViewportSize({ width: 390, height: 844 });
  await sleep(1500);
  const phone = (await until(async () => { const t = await tiles(c.page); return t.filter(x => x.state === 'live' && x.playing).length === 3 ? t : null; }, 6000)) ?? await tiles(c.page);
  const fits = await c.page.evaluate(() => { const bar = document.querySelector('.media-bar').getBoundingClientRect(), dock = document.querySelector('.dock').getBoundingClientRect(); return { bar: bar.left >= 0 && bar.right <= innerWidth && bar.top >= 0, dock: dock.bottom <= innerHeight + 1 && dock.width > 300, scroll: document.documentElement.scrollWidth <= innerWidth }; });
  check('phone width (390 px): tiles still play, controls and the assistant dock are on screen, no sideways scroll', phone.filter(t => t.state === 'live' && t.playing).length === 3 && fits.bar && fits.dock && fits.scroll, JSON.stringify(fits) + ' ' + fmt(phone));
  await shot(c.page, '02c-phone');
  await c.page.setViewportSize({ width: 1280, height: 800 });
  for (const p of (await view(A, code)).players.filter(p => p.bot)) await run('room.remove', A, code, { player: p.id });
  await run('setup.fixDeal', A, code, { seats: v0.players.map(p => p.id), cards: deck });

  // ── toggles ──
  await b.page.click('[data-command="ui.toggleCamera"]');
  ok = await until(async () => { const [x, y] = [await tiles(a.page), await tiles(b.page)]; return x.find(t => t.name === 'Bo').state === 'off' && y.find(t => t.name === 'Bo').state === 'off'; }, 6000);
  check('camera off: Bo\'s tile is the avatar for Ann and for Bo (said, not held)', ok, fmt(await tiles(a.page)));
  await shot(a.page, '03-camera-off');
  await b.page.click('[data-command="ui.toggleCamera"]');
  ok = await until(async () => { const x = await tiles(a.page); const t = x.find(t => t.name === 'Bo'); return t.state === 'live' && t.playing; }, 10000);
  check('camera on again: Bo is live for Ann', ok);
  ok = await until(async () => (await tiles(a.page, 100)).find(t => t.name === 'Bo').talking, 15000, 100);
  check('speaking indicator: Bo\'s tile lights when Bo\'s (fake) microphone sounds', ok);
  await b.page.click('[data-command="ui.toggleMic"]');
  await sleep(2500);
  let talked = false; for (let i = 0; i < 25; i++) { if ((await tiles(a.page, 100)).find(t => t.name === 'Bo').talking) talked = true; }
  const micMuted = (await participants(room)).find(p => p.name === 'Bo').tracks.join();
  check('microphone muted: Bo no longer lights up; LiveKit holds the microphone track as muted', !talked && /MICROPHONE\(muted\)/.test(micMuted), micMuted);
  const badges = async page => page.evaluate(() => [...document.querySelectorAll('.seat')].filter(s => s.querySelector('.seat-muted')).map(s => s.querySelector('.seat-name')?.textContent).join(','));
  ok = await until(async () => (await badges(a.page)) === 'Bo' && (await badges(c.page)) === 'Bo' && (await badges(b.page)) === 'Bo', 8000);
  check('muted-mic badge: Bo\'s tile shows it on every page (Bo\'s own too), and no one else\'s', ok, `${await badges(a.page)} / ${await badges(b.page)} / ${await badges(c.page)}`);
  await shot(a.page, '03b-mic-muted-badge');
  await b.page.click('[data-command="ui.toggleMic"]');
  ok = await until(async () => !(await badges(a.page)) && !(await badges(b.page)), 8000);
  check('muted-mic badge: gone everywhere once Bo unmutes', ok, `${await badges(a.page)} / ${await badges(b.page)}`);
  await a.page.click('[aria-label="Choose microphone, camera and speaker"]');
  await a.page.waitForSelector('.media-devices');
  await sleep(600);
  const devs = await a.page.evaluate(() => [...document.querySelectorAll('.media-devices select')].map(s => s.options.length));
  check('device selection lists microphones, cameras and speakers', devs.length === 3 && devs.every(n => n >= 1), `options: ${devs.join(' / ')}`);
  const settings = await a.page.evaluate(() => { const b = document.querySelector('.media-settings'); return { open: b?.classList.contains('is-open'), expanded: b?.getAttribute('aria-expanded'), head: document.querySelector('.media-devices-head')?.textContent }; });
  check('call settings: the cog is lit while its menu is open, and the menu is titled', settings.open && settings.expanded === 'true' && settings.head === 'Call settings', settings);
  // Choosing a speaker routes every remote voice there, and is remembered. Headless Chromium has only its default
  // output, so its id stands in for a real second device.
  const routed = await a.page.evaluate(async () => {
    const outs = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audiooutput').map(d => d.deviceId);
    const id = outs.find(d => d && d !== 'default' && d !== 'communications') ?? 'default';
    await window.__cwMedia.setOutput(id);
    const els = [...document.querySelectorAll('[data-media="audio"] audio')];
    const r = { id, n: els.length, sinks: els.map(e => e.sinkId), stored: localStorage.getItem('cw.out') };
    await window.__cwMedia.setOutput('');
    return r;
  });
  check('speaker choice: every remote voice plays through the chosen output, and it is remembered', routed.n >= 2 && routed.sinks.every(s => s === routed.id) && routed.stored === routed.id, JSON.stringify(routed));
  await shot(a.page, '04-devices');
  await a.page.keyboard.press('Escape');

  // ── night ──
  await run('game.start', A, code);
  ok = await until(async () => all((await everyone()).flat(), t => t.state === 'off'), 6000);
  check('night: every tile is an avatar on every page', ok);
  let ps = await until(async () => { const x = await participants(room); return x.length === 3 && x.every(p => !p.perm.pub && !p.perm.sub && !p.tracks.length) ? x : null; }, 8000);
  check('night, server side: LiveKit has revoked publish and subscribe for all and holds no tracks', ps, perms(await participants(room)));
  await shot(b.page, '05-night');

  // ── day ──
  ok = await until(async () => { const e = await everyone(); return (await view(A, code)).phase === 'day' && all(e.flat(), t => t.state === 'live' && t.playing); }, 60000);
  check('day: everyone is live again without touching anything', ok, (await everyone()).map(fmt).join(' / '));
  console.log('      LiveKit says:', perms(await participants(room)));
  await shot(a.page, '06-day-live');
  const seats = (await view(A, code)).players; const boSeat = seats.find(p => p.name === 'Bo').seat;
  const boId = seats.find(p => p.name === 'Bo').id;

  // ── a real drop, first: Bo's network goes silent for CUT seconds ──
  for (const [p, n] of [[a.page, 'Bo'], [b.page, 'Ann'], [b.page, 'Bo']]) await watch(p, n);
  await sleep(1500);
  let t0 = Date.now();
  b.drop(true);
  await sleep(6000); await shot(a.page, '07-real-drop-6s-ann'); await shot(b.page, '07-real-drop-6s-bo');
  await sleep(Math.max(0, 17000 - (Date.now() - t0))); await shot(a.page, '08-real-drop-17s-ann'); await shot(b.page, '08-real-drop-17s-bo');
  await sleep(CUT * 1000 - (Date.now() - t0));
  b.drop(false);
  ok = await until(async () => { const e = await everyone(); return all(e.flat(), t => t.state === 'live' && t.playing && !t.offline); }, 60000);
  const backDrop = Date.now() - t0;
  check('real drop: everyone is live again by themselves afterwards', ok, `${(backDrop / 1000).toFixed(1)}s after the drop began`);
  await sleep(1500); // let the samplers see the pictures moving again
  const dropAnn = await timeline(a.page, 'Bo', t0), dropBo = await timeline(b.page, 'Ann', t0), dropSelf = await timeline(b.page, 'Bo', t0);
  await sleep(3000);

  // ── the Hush: Ann cuts Bo for CUT seconds ──
  const spare = await run('media.join', B, code); // a token minted a moment before the cut, as a tampered client might hoard
  for (const [p, n] of [[a.page, 'Bo'], [b.page, 'Ann'], [b.page, 'Bo']]) await watch(p, n);
  await sleep(1500);
  t0 = Date.now();
  await run('day.cutLine', A, code, { seat: boSeat });
  const gone = await until(async () => !(await participants(room)).some(p => p.identity === boId), 5000, 150);
  check('cut, server side: LiveKit no longer holds Bo', gone, `${Date.now() - t0}ms after the command`);
  const refused = await run('media.join', B, code).then(() => 'a token was issued', e => String(e.message));
  check('cut: the server mints no token for Bo (refused in the words of an unreachable server)', /UNREACHABLE/.test(refused), refused.slice(0, 80));
  // A tampered client: reconnect with the token hoarded before the cut. LiveKit cannot unsign it; the sweep must remove it.
  const tamper = await a.ctx.newPage();
  await tamper.goto(APP + '/');
  const stayed = await tamper.evaluate(async ({ url, token }) => {
    const lk = await import('/node_modules/livekit-client/dist/livekit-client.esm.mjs');
    const room = new lk.Room(); const t = Date.now();
    try { await room.connect(url, token); } catch (e) { return 'could not connect: ' + String(e).slice(0, 80); }
    return await new Promise(res => { room.on(lk.RoomEvent.Disconnected, r => res(`in for ${Date.now() - t}ms, then put out (reason ${r})`)); setTimeout(() => res('STILL IN after 8s'), 8000); });
  }, { url: spare.url, token: spare.token }).catch(e => 'error ' + String(e).slice(0, 120));
  await tamper.close();
  check('cut: a client that comes back in with a token hoarded before the cut is put out again', /put out|could not connect/.test(stayed), stayed);
  const still = (await participants(room)).map(p => p.name).sort().join();
  check('cut, server side: a few seconds on, LiveKit still holds only the other two', still === 'Ann,Cy', still);
  await sleep(Math.max(0, 6000 - (Date.now() - t0))); await shot(a.page, '09-cut-6s-ann'); await shot(b.page, '09-cut-6s-bo');
  await sleep(Math.max(0, 17000 - (Date.now() - t0)));
  const during = await tiles(a.page);
  await shot(a.page, '10-cut-17s-ann'); await shot(b.page, '10-cut-17s-bo');
  check('cut: to Ann, Bo is a frozen picture under the ordinary Offline overlay', during.find(t => t.name === 'Bo').state === 'held' && during.find(t => t.name === 'Bo').stillLit && during.find(t => t.name === 'Bo').offline, fmt(during));
  ok = await until(async () => { const e = await everyone(); return all(e.flat(), t => t.state === 'live' && t.playing && !t.offline); }, 60000);
  const backCut = Date.now() - t0;
  check('cut: media comes back both ways by itself when the cut ends', ok, `${(backCut / 1000).toFixed(1)}s after the cut began`);
  await sleep(1500);
  const cutAnn = await timeline(a.page, 'Bo', t0), cutBo = await timeline(b.page, 'Ann', t0), cutSelf = await timeline(b.page, 'Bo', t0);
  await shot(a.page, '11-after-cut');

  console.log('\nWhat ANN saw of BO\n  real drop:  ' + dropAnn.join('  →  ') + '\n  Hush cut:   ' + cutAnn.join('  →  '));
  console.log('What BO saw of ANN (and of the page itself)\n  real drop:  ' + dropBo.join('  →  ') + '\n  Hush cut:   ' + cutBo.join('  →  ') + '\n');
  const shape = tl => tl.map(x => x.replace(/^\+[\d.]+s /, '')).join(' → ');
  check('the two cases show the same sequence of states to the others', shape(dropAnn) === shape(cutAnn));
  check('the two cases show the same sequence of states to the one cut off', shape(dropBo) === shape(cutBo));
  console.log('What BO saw of BO\'s own picture\n  real drop:  ' + (dropSelf.join('  →  ') || '(no change: live throughout)') + '\n  Hush cut:   ' + (cutSelf.join('  →  ') || '(no change: live throughout)'));
  check('the one cut off keeps their own picture in both cases', shape(dropSelf) === shape(cutSelf) && !/frozen|avatar/.test(shape(cutSelf)));
  check('no page reloaded during the run', pages.every(p => (p.__loads ?? 0) <= 1), pages.map(p => p.__loads).join('/'));

  // ── vote: the call goes dark for everyone at once, and comes back with the result ──
  await run('day.endDiscussion', A, code);
  ok = await until(async () => all((await everyone()).flat(), t => t.state === 'off'), 6000);
  check('vote: every tile is an avatar on every page', ok, (await everyone()).map(fmt).join(' / '));
  ps = await until(async () => { const x = await participants(room); return x.length === 3 && x.every(p => !p.perm.pub && !p.perm.sub && !p.tracks.length) ? x : null; }, 8000);
  check('vote, server side: LiveKit has revoked publish and subscribe for all and holds no tracks', ps, perms(await participants(room)));
  const closed = await a.page.evaluate(() => ['ui.toggleMic', 'ui.toggleCamera'].every(c => document.querySelector(`[data-command="${c}"]`)?.disabled));
  const note = await a.page.evaluate(() => document.querySelector('.media-note')?.textContent ?? '');
  check('vote: the microphone and camera buttons are closed and say why', closed && /Voting/.test(note), note);
  await shot(a.page, '12-vote');
  for (const [t, seat] of [[A, 1], [B, 2], [C, 0]]) await run('day.vote', t, code, { seat }).catch(() => {});
  ok = await until(async () => { const e = await everyone(); return (await view(A, code)).phase === 'ended' && all(e.flat(), t => t.state === 'live' && t.playing); }, 40000);
  check('the result: everyone is live again without touching anything', ok, (await everyone()).map(fmt).join(' / '));

  // ── leaving is said out loud ──
  await b.page.click('[data-command="ui.leaveMedia"]');
  ok = await until(async () => (await tiles(a.page)).find(t => t.name === 'Bo').state === 'off', 5000);
  check('leaving the call: Bo is the avatar at once (not a held frame)', ok, fmt(await tiles(a.page)));

  await browser.close();
  const failed = results.filter(r => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${failed.length ? ': FAILED ' + failed.map(f => f.name).join('; ') : ''}`);
  process.exit(failed.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
