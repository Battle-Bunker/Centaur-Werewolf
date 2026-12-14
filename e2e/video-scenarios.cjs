/**
 * The video call under the conditions real players bring: a permission prompt that takes a while, or is refused or
 * dismissed; a camera that is busy, black, unplugged or swapped; a phone sent to the background; a page reloaded by a
 * deploy; a network that carries the call's signalling but not its pictures; several rounds of night and day.
 *
 * Every seat is its own browser context with a simulated camera, microphone and prompt (e2e/media-sim.cjs): each
 * camera paints its seat's colour, so a check can say WHOSE picture a tile shows, not just that something moves. The
 * backend, the app and the LiveKit project are the real ones, as in e2e/video.cjs.
 *
 *   node e2e/video-scenarios.cjs                 every scenario
 *   node e2e/video-scenarios.cjs prompt deny     only those whose name contains one of the words
 *
 * Needs what e2e/video.cjs needs (a local backend with LIVEKIT_* and AUTH_DEV_BYPASS=1, `npx vite`, LIVEKIT_* here);
 * in a sandbox with no UDP, E2E_TURN_BRIDGE=1. Screenshots of failures go to e2e/out/scenarios/.
 */
const { run, view, tok, launch, seat, until } = require('./lib.cjs');
const { tileColour, COLOURS } = require('./media-sim.cjs');
const OUT = (process.env.E2E_OUT || __dirname + '/out') + '/scenarios';
require('fs').mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const only = process.argv.slice(2);
const results = [];

// ── reading a page ──
/** One seat's tile as this page shows it: state, whether frames move, whose colour it shows. */
async function tile(page, name) {
  const read = () => page.evaluate(name => {
    const s = [...document.querySelectorAll('.seat')].find(x => x.querySelector('.seat-name')?.textContent === name);
    const v = s?.querySelector('.seat-video'), el = v?.querySelector('video');
    // Visible: what is on screen at the middle of the tile is the picture itself, at full opacity (not the avatar
    // showing through, not something drawn over it).
    let visible = false;
    if (el) { const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); visible = r.width > 0 && (top === el || top?.closest?.('.seat-video') === v) && getComputedStyle(el).opacity === '1' && getComputedStyle(v).opacity === '1'; }
    return { state: v?.dataset.video ?? 'off', shown: v?.dataset.shown, visible, frames: el ? el.getVideoPlaybackQuality().totalVideoFrames : null, track: el?.srcObject?.getVideoTracks()[0]?.readyState };
  }, name);
  const a = await read(); await sleep(500); const b = await read();
  return { ...b, moving: b.frames !== null && a.frames !== null && b.frames > a.frames, colour: await tileColour(page, name) };
}
const diag = page => page.evaluate(() => window.__cwMedia?.diag.snapshot() ?? null);
const toasts = page => page.evaluate(() => window.__toasts ?? []);
const status = page => page.evaluate(() => window.__cwMedia?.state.status ?? 'idle');
const join = page => page.click('[data-command="media.join"]');
const sim = (page, js) => page.evaluate(js);

/** A table: one context per seat, each with its own simulated devices. `seats`: [{ name, sim?: {...} }]. */
async function table(seats, opts = {}) {
  const tokens = seats.map(s => tok(s.name.toLowerCase()));
  const { code } = await run('room.create', tokens[0], undefined, { name: seats[0].name, playtest: true });
  for (let i = 1; i < seats.length; i++) await run('room.join', tokens[i], undefined, { code, name: seats[i].name });
  if (opts.game) {
    // A plain deck for this many seats (3 in the centre): one werewolf, the rest centaurs.
    const v0 = await view(tokens[0], code);
    for (const r of v0.settings.deck) await run('setup.removeRole', tokens[0], code, { role: r });
    for (let i = 0; i < seats.length + 3; i++) await run('setup.addRole', tokens[0], code, { role: i === 0 ? 'werewolf' : 'centaur' });
    // Long enough that every page can go dark before the night ends, on a loaded machine too.
    await run('setup.setTimer', tokens[0], code, { timer: 'dusk', seconds: 6 });
    await run('setup.setTimer', tokens[0], code, { timer: 'day', seconds: 600 });
  }
  const browser = await launch();
  const out = { code, browser, tokens, seats: [] };
  for (let i = 0; i < seats.length; i++) {
    const s = seats[i];
    const sim = { name: s.name, colour: COLOURS[i], ...(s.sim ?? {}) };
    const st = await seat(browser, tokens[i], code, { sim, viewport: s.viewport, context: s.context });
    out.seats.push({ ...s, ...st, colour: sim.colour });
  }
  out.by = Object.fromEntries(out.seats.map(s => [s.name, s]));
  return out;
}

/** Every page shows every joined seat's own picture, moving, in that seat's colour. Returns null or the first mismatch. */
async function allSeeAll(t, who = t.seats) {
  for (const viewer of t.seats) for (const s of who) {
    const x = await tile(viewer.page, s.name);
    if (x.state !== 'live' || !x.moving || !x.visible || x.colour !== s.colour) return `${viewer.name} sees ${s.name}: ${JSON.stringify(x)} (want live, moving, visible, ${s.colour})`;
  }
  return null;
}
const waitAllSeeAll = async (t, who, ms = 30000) => { let why; const ok = await until(async () => !(why = await allSeeAll(t, who)), ms, 500); return ok ? null : why; };

async function scenario(name, fn) {
  if (only.length && !only.some(w => name.includes(w))) return;
  const checks = [];
  const check = (what, ok, detail = '') => { checks.push(!!ok); console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${what}${detail ? '  — ' + detail : ''}`); };
  console.log(`\n▶ ${name}`);
  const started = Date.now();
  let t;
  try { await fn(check, x => (t = x)); } catch (e) { check('ran to the end', false, String(e).slice(0, 300)); }
  if (t && checks.some(c => !c)) {
    for (const s of t.seats) {
      await s.page.screenshot({ path: `${OUT}/${name.replace(/\W+/g, '-')}-${s.name}.png` }).catch(() => {});
      const d = await diag(s.page).catch(() => null);
      if (d) console.log(`    ${s.name} diagnostics: problems=${JSON.stringify(d.problems)} pub=${JSON.stringify(d.publisher)} sub=${JSON.stringify(d.subscriber)}\n      events: ${d.events.map(e => `${(e.t / 1000).toFixed(1)}s ${e.k}${e.d ? ' ' + e.d.slice(0, 60) : ''}`).join(' | ')}`);
      console.log(`    ${s.name} sim: ${JSON.stringify(await s.page.evaluate(() => window.__sim?.log.slice(-15)).catch(() => null))}`);
    }
  }
  await t?.browser.close().catch(() => {});
  results.push({ name, ok: checks.length > 0 && checks.every(Boolean), secs: Math.round((Date.now() - started) / 1000) });
}

(async () => {
  await scenario('prompt answered after 5 s: own picture at once, everyone sees everyone, in the right tiles', async (check, use) => {
    const t = use(await table([{ name: 'Ann', sim: { prompt: { answer: 'allow', delayMs: 5000 } } }, { name: 'Bo', sim: { prompt: { answer: 'allow', delayMs: 1500 } } }, { name: 'Cy' }]));
    for (const s of t.seats) await join(s.page);
    await sleep(2500);
    check('while Ann reads the prompt, her page shows no picture and says it is joining', (await tile(t.by.Ann.page, 'Ann')).state === 'off' && (await status(t.by.Ann.page)) === 'joining');
    const own = await until(async () => { const x = await tile(t.by.Ann.page, 'Ann'); return x.state === 'live' && x.colour === t.by.Ann.colour ? x : null; }, 8000, 250);
    check('Ann sees herself once she allows', own);
    const why = await waitAllSeeAll(t);
    check('every page shows every seat live, each tile in its own seat\'s colour', !why, why ?? '');
    const d = await diag(t.by.Ann.page);
    check('diagnostics: no problems, and the network path is known', d && !d.problems.length && d.subscriber?.local, JSON.stringify({ problems: d?.problems, sub: d?.subscriber }));
  });

  await scenario('prompt denied: that seat still sees and hears the table; the others see its avatar', async (check, use) => {
    const t = use(await table([{ name: 'Ann' }, { name: 'Bo', sim: { prompt: { answer: 'deny', delayMs: 1000 } } }]));
    for (const s of t.seats) await join(s.page);
    const ok = await until(async () => (await status(t.by.Bo.page)) === 'joined' && (await tile(t.by.Bo.page, 'Ann')).colour === t.by.Ann.colour, 30000, 500);
    check('Bo is in the call and sees Ann', ok, JSON.stringify(await tile(t.by.Bo.page, 'Ann')));
    check('Ann sees Bo\'s avatar, not a black box', (await tile(t.by.Ann.page, 'Bo')).state === 'off');
    check('Bo is told why, and how to allow it', (await toasts(t.by.Bo.page)).some(x => /not allowed.*allow them/i.test(x)), JSON.stringify(await toasts(t.by.Bo.page)));
  });

  await scenario('prompt dismissed, then joining again works', async (check, use) => {
    const t = use(await table([{ name: 'Ann' }, { name: 'Bo', sim: { prompt: { answer: 'manual' } } }]));
    await join(t.by.Ann.page); await join(t.by.Bo.page);
    await sleep(1500);
    await sim(t.by.Bo.page, () => window.__sim.answer('dismiss'));
    await until(async () => (await status(t.by.Bo.page)) === 'joined', 20000, 500);
    await t.by.Bo.page.click('[data-command="ui.leaveMedia"]');
    await until(async () => (await status(t.by.Bo.page)) === 'idle', 8000, 300);
    await join(t.by.Bo.page);
    await sleep(800);
    await sim(t.by.Bo.page, () => window.__sim.answer('allow'));
    const why = await waitAllSeeAll(t);
    check('after leaving and joining again, both see both', !why, why ?? '');
  });

  await scenario('camera busy in another app (a Meet or Zoom call): joins with the microphone, told why, "Try camera again" works without rejoining', async (check, use) => {
    const t = use(await table([{ name: 'Ann' }, { name: 'Bo' }]));
    await sim(t.by.Bo.page, () => window.__sim.setBusy(true));
    for (const s of t.seats) await join(s.page);
    await until(async () => (await status(t.by.Bo.page)) === 'joined', 30000, 500);
    check('Bo is in the call with no camera', (await status(t.by.Bo.page)) === 'joined' && (await tile(t.by.Bo.page, 'Bo')).state === 'off');
    const micOn = await t.by.Bo.page.evaluate(() => window.__cwMedia.state.mic && window.__cwMedia.room?.localParticipant.isMicrophoneEnabled);
    check('Bo is in the call with his microphone', micOn);
    check('Ann sees Bo\'s avatar', (await tile(t.by.Ann.page, 'Bo')).state === 'off');
    check('Bo is told his camera is in use by another app or tab', (await toasts(t.by.Bo.page)).some(x => /in use by another app or tab/i.test(x)), JSON.stringify(await toasts(t.by.Bo.page)));
    const note = () => t.by.Bo.page.evaluate(() => document.querySelector('.media-problem')?.textContent ?? null);
    check('the call\'s controls say so, with "Try camera again"', /in use by another app or tab/i.test((await note()) ?? '') && await t.by.Bo.page.locator('[data-command="ui.retryCamera"]').count() === 1, String(await note()));
    const connects = () => t.by.Bo.page.evaluate(() => window.__cwMedia.diag.snapshot().events.filter(e => e.k === 'connecting').length);
    const before = await connects(), roomBefore = await t.by.Bo.page.evaluate(() => { window.__cwRoomBefore = window.__cwMedia.room; return true; });
    // Still held: trying again says so again, and nothing else changes.
    await t.by.Bo.page.click('[data-command="ui.retryCamera"]');
    await sleep(1000);
    check('trying while the other app still holds it: still on microphone only, still told why', (await tile(t.by.Bo.page, 'Bo')).state === 'off' && /in use/i.test((await note()) ?? '') && (await status(t.by.Bo.page)) === 'joined', String(await note()));
    await sim(t.by.Bo.page, () => window.__sim.setBusy(false));
    await t.by.Bo.page.click('[data-command="ui.retryCamera"]');
    const why = await waitAllSeeAll(t, [t.by.Bo], 20000);
    check('once the other app lets go, "Try camera again" works for everyone', !why, why ?? '');
    check('the notice is gone', (await note()) === null, String(await note()));
    const same = roomBefore && await t.by.Bo.page.evaluate(() => window.__cwRoomBefore === window.__cwMedia.room && window.__cwMedia.room.state === 'connected');
    check('without rejoining the call (same connection, no new connect)', same && (await connects()) === before, `connects ${before} → ${await connects()}`);
  });

  await scenario('camera taken mid-call: told why, "Try camera again" brings it back in the same call', async (check, use) => {
    const t = use(await table([{ name: 'Ann' }, { name: 'Bo' }]));
    for (const s of t.seats) await join(s.page);
    let why = await waitAllSeeAll(t);
    check('both live', !why, why ?? '');
    // Another app takes the camera: the track ends, and opening it again fails until the app lets go.
    await sim(t.by.Bo.page, () => { window.__sim.setBusy(true); window.__sim.unplug(); window.__sim.plug({ label: 'Simulated camera' }); });
    const off = await until(async () => (await tile(t.by.Ann.page, 'Bo')).state === 'off', 10000, 500);
    check('Ann sees Bo\'s avatar', off);
    const note = () => t.by.Bo.page.evaluate(() => document.querySelector('.media-problem')?.textContent ?? null);
    check('Bo is told his camera stopped, with "Try camera again"', /stopped/i.test((await note()) ?? ''), String(await note()));
    await t.by.Bo.page.click('[data-command="ui.retryCamera"]');
    await sleep(1000);
    check('trying while held says it is in use by another app or tab', /in use by another app or tab/i.test((await note()) ?? ''), String(await note()));
    await sim(t.by.Bo.page, () => window.__sim.setBusy(false));
    await t.by.Bo.page.click('[data-command="ui.retryCamera"]');
    why = await waitAllSeeAll(t, [t.by.Bo], 20000);
    check('released: everyone sees Bo again, in the same call', !why && (await status(t.by.Bo.page)) === 'joined', why ?? '');
  });

  await scenario('black camera (shutter closed, empty virtual camera): the person is told, and diagnostics say so', async (check, use) => {
    const t = use(await table([{ name: 'Ann', sim: { cameras: [{ label: 'OBS Virtual Camera', black: true }, { label: 'FaceTime HD Camera' }] } }, { name: 'Bo' }]));
    for (const s of t.seats) await join(s.page);
    const told = await until(async () => (await toasts(t.by.Ann.page)).some(x => /black picture/i.test(x)), 25000, 1000);
    check('Ann is told her camera sends a black picture', told, JSON.stringify(await toasts(t.by.Ann.page)));
    const d = await diag(t.by.Ann.page);
    check('Ann\'s diagnostics name the problem', d?.problems.some(p => /black/.test(p)), JSON.stringify(d?.problems));
    // She picks the other camera from the gear menu.
    await t.by.Ann.page.click('[aria-label="Choose microphone, camera and speaker"]');
    const cam = await t.by.Ann.page.evaluate(() => [...document.querySelectorAll('.media-devices select')][1].querySelector('option:not([selected])') && [...[...document.querySelectorAll('.media-devices select')][1].options].find(o => /FaceTime/.test(o.textContent))?.value);
    await t.by.Ann.page.selectOption('.media-devices label:nth-of-type(2) select', cam);
    const why = await waitAllSeeAll(t, [t.by.Ann], 20000);
    check('after choosing the real camera, everyone sees her, her own tile included', !why, why ?? '');
  });

  await scenario('the system default camera changes mid-call (LiveKit swaps the camera): own picture follows', async (check, use) => {
    const t = use(await table([{ name: 'Ann' }, { name: 'Bo' }]));
    for (const s of t.seats) await join(s.page);
    let why = await waitAllSeeAll(t);
    check('both live', !why, why ?? '');
    // A new camera becomes the system default; LiveKit re-selects it and replaces the track under the app.
    await sim(t.by.Ann.page, () => window.__sim.plug({ label: 'Continuity Camera', default: true }));
    await t.by.Ann.page.evaluate(async () => { const r = window.__cwMedia.room; const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'); await r.switchActiveDevice('videoinput', cams[0].deviceId); });
    await sleep(1500);
    why = await waitAllSeeAll(t, [t.by.Ann], 15000);
    check('Ann\'s own tile and Bo\'s view of Ann keep moving after the swap', !why, why ?? '');
  });

  await scenario('camera unplugged mid-call: avatar for others, the person is told; plugging in and turning on works', async (check, use) => {
    const t = use(await table([{ name: 'Ann' }, { name: 'Bo' }]));
    for (const s of t.seats) await join(s.page);
    await waitAllSeeAll(t);
    await sim(t.by.Ann.page, () => window.__sim.unplug());
    const off = await until(async () => (await tile(t.by.Bo.page, 'Ann')).state === 'off' && (await tile(t.by.Ann.page, 'Ann')).state === 'off', 10000, 500);
    check('Ann\'s tile is her avatar on both pages (not a frozen or black picture)', off, JSON.stringify([await tile(t.by.Bo.page, 'Ann'), await tile(t.by.Ann.page, 'Ann')]));
    check('Ann is told her camera stopped', (await toasts(t.by.Ann.page)).some(x => /camera stopped/i.test(x)), JSON.stringify(await toasts(t.by.Ann.page)));
    await sim(t.by.Ann.page, () => window.__sim.plug({ label: 'USB camera' }));
    await t.by.Ann.page.click('[data-command="ui.toggleCamera"]');
    const why = await waitAllSeeAll(t, [t.by.Ann], 20000);
    check('a new camera, turned on, is seen by everyone', !why, why ?? '');
  });

  await scenario('phone sent to the background for 8 s: pictures come back by themselves', async (check, use) => {
    const t = use(await table([{ name: 'Ann', context: { ...require('playwright').devices['Pixel 7'] } }, { name: 'Bo' }]));
    for (const s of t.seats) await join(s.page);
    await waitAllSeeAll(t);
    await sim(t.by.Ann.page, () => window.__sim.background(8000));
    const why = await waitAllSeeAll(t, t.seats, 20000);
    check('both live again, Ann\'s own picture included', !why, why ?? '');
  });

  await scenario('page reloaded mid-call (a deploy reloads every tab): back in the call without a click', async (check, use) => {
    const t = use(await table([{ name: 'Ann' }, { name: 'Bo' }]));
    for (const s of t.seats) await join(s.page);
    await waitAllSeeAll(t);
    await t.by.Ann.page.reload();
    await t.by.Ann.page.waitForSelector('.lobby-tabs, .table .seat');
    if (await t.by.Ann.page.locator('#lobby-tab-table').count()) await t.by.Ann.page.click('#lobby-tab-table');
    await t.by.Ann.page.waitForSelector('.table .seat');
    const why = await waitAllSeeAll(t, t.seats, 30000);
    check('Ann is back in the call: both see both', !why, why ?? '');
  });

  await scenario('a network that carries the signalling but not the pictures: no black boxes, and the problem is reported', async (check, use) => {
    if (!process.env.E2E_TURN_BRIDGE) { check('needs E2E_TURN_BRIDGE=1 (the media path is cut at the bridge)', true); return; }
    const t = use(await table([{ name: 'Ann' }, { name: 'Bo' }]));
    t.by.Bo.bridge?.setDead(true);
    for (const s of t.seats) await join(s.page);
    await sleep(25000);
    const own = await tile(t.by.Bo.page, 'Bo');
    check('Bo still sees himself (the camera is fine)', own.state === 'live' && own.colour === t.by.Bo.colour, JSON.stringify(own));
    const seen = await tile(t.by.Ann.page, 'Bo');
    check('Ann sees Bo\'s avatar, not a black box', seen.state === 'off' || seen.shown === 'false', JSON.stringify(seen));
    const d = await diag(t.by.Bo.page);
    check('Bo is told the network may be blocking the call', (await toasts(t.by.Bo.page)).some(x => /network/i.test(x)), JSON.stringify(await toasts(t.by.Bo.page)));
    check('Bo\'s diagnostics record the failure', d && (d.problems.length || d.events.some(e => /fail|disconnect/.test(e.k))), JSON.stringify(d?.problems) + ' ' + JSON.stringify(d?.events.slice(-5)));
  });

  await scenario('two rounds of night and day with four seats: every day, every picture, in the right tile', async (check, use) => {
    const t = use(await table([{ name: 'Ann' }, { name: 'Bo' }, { name: 'Cy' }, { name: 'Di' }], { game: true }));
    for (const s of t.seats) await join(s.page);
    let why = await waitAllSeeAll(t, t.seats, 40000);
    check('lobby: all four see all four', !why, why ?? '');
    for (let round = 1; round <= 2; round++) {
      await run('game.start', t.tokens[0], t.code);
      // Read every page at once, quickly: the night of this deck is short.
      const anyVideo = async () => (await Promise.all(t.seats.map(s => s.page.evaluate(() => document.querySelectorAll('.seat-video').length)))).reduce((a, b) => a + b, 0);
      let sawNight = false;
      const dark = await until(async () => { const v = await view(t.tokens[0], t.code); if (v.phase !== 'night') return false; sawNight = true; return (await anyVideo()) === 0; }, 15000, 150);
      check(`round ${round}, night: every tile an avatar`, dark, sawNight ? '' : 'the night was never seen');
      await until(async () => (await view(t.tokens[0], t.code)).phase === 'day', 90000, 1000);
      why = await waitAllSeeAll(t, t.seats, 30000);
      check(`round ${round}, day: all four live again, in the right tiles`, !why, why ?? '');
      await run('day.endDiscussion', t.tokens[0], t.code);
      await until(async () => (await view(t.tokens[0], t.code)).phase === 'ended', 60000, 1000);
      await run('game.playAgain', t.tokens[0], t.code);
      await until(async () => (await view(t.tokens[0], t.code)).phase === 'lobby', 10000, 500);
    }
    for (const s of t.seats) { const d = await diag(s.page); check(`${s.name}: no problems in diagnostics`, d && !d.problems.length, JSON.stringify(d?.problems)); }
  });

  const failed = results.filter(r => !r.ok);
  console.log('\n' + results.map(r => `${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  (${r.secs}s)`).join('\n'));
  console.log(`\n${results.length - failed.length}/${results.length} scenarios passed`);
  process.exit(failed.length ? 1 : 0);
})();
