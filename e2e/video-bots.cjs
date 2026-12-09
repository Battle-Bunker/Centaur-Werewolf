/**
 * Camera bots: for testing the video call by hand, without gathering people. Each bot seat at a play-test table gets
 * a headless browser with a simulated camera (e2e/media-sim.cjs: its own colour, its name and a running clock) that
 * sits in that seat's place in the room's LiveKit call. Open the room in your own browser, on your phone, on two
 * devices at once, and the bot seats show live pictures; their cameras close at night and come back at dawn, like
 * anyone's, because the server treats them as the seats they sit in.
 *
 *   1. In the app: create a PLAY-TEST table and add bots to it (as many as you want pictures).
 *   2. Run, where the LIVEKIT_* variables are set (a Claude cloud session has them):
 *        node e2e/video-bots.cjs ABCD                       against the local backend (.env.local)
 *        CONVEX_DEPLOY_KEY='dev:…' node e2e/video-bots.cjs ABCD   against that deployment (the shared dev site)
 *      Options: --minutes 30 (how long they stay), --audio (each also sends a quiet tone, so speaking rings light up),
 *      --black Ash (that bot's camera sends black), --flaky Ash (that bot drops off the network for 20 s every 2 min).
 *   3. Ctrl-C (or the time running out) takes them out of the call.
 *
 * In a sandbox with no UDP, set E2E_TURN_BRIDGE=1, as for the other video checks. Nothing here touches the game: the
 * bots never send a command, and they only ever publish (they subscribe to nothing).
 */
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const crypto = require('crypto');
const path = require('path');
const { simulate, COLOURS } = require('./media-sim.cjs');

const argv = process.argv.slice(2);
const flag = (name, dflt) => { const i = argv.indexOf('--' + name); if (i < 0) return dflt; const v = argv[i + 1]; return v && !v.startsWith('--') ? v : true; };
const code = argv.find(a => /^[A-Za-z]{4}$/.test(a));
if (!code) { console.error('Usage: node e2e/video-bots.cjs ROOM [--minutes 30] [--audio] [--black NAME] [--flaky NAME]'); process.exit(2); }
for (const k of ['LIVEKIT_API_KEY', 'LIVEKIT_API_SECRET']) if (!process.env[k]) { console.error(`${k} is not set.`); process.exit(2); }
const minutes = +flag('minutes', 30), audio = !!flag('audio', false), black = flag('black', ''), flaky = flag('flaky', '');
const ROOT = path.resolve(__dirname, '..');

/** The room's call and its bot seats, from the deployment (`media:cameraBots`, which also turns syncing on). */
function botsOf(code) {
  const out = execFileSync('npx', ['convex', 'run', 'media:cameraBots', JSON.stringify({ code })], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  return JSON.parse(out.slice(out.indexOf('{')));
}

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
/** A LiveKit token for one bot: publish only, its seat's identity. The server sets its permissions per phase afterwards. */
function token(room, bot) {
  const now = Math.floor(Date.now() / 1000);
  const body = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ iss: process.env.LIVEKIT_API_KEY, sub: bot.identity, name: bot.name, nbf: now - 10, exp: now + 600, metadata: JSON.stringify({ bot: true }), video: { room, roomJoin: true, canPublish: bot.policy.video || bot.policy.audio, canSubscribe: false, canPublishData: false, canPublishSources: ['camera', ...(audio ? ['microphone'] : [])] } });
  return body + '.' + crypto.createHmac('sha256', process.env.LIVEKIT_API_SECRET).update(body).digest('base64url');
}

/** Runs in the bot's page: connect, publish when allowed, republish after the night, come back after a drop. */
function botPage({ url, audio }) {
  const LK = window.LivekitClient;
  const log = m => console.log(`[bot] ${m}`);
  let room, cam, mic;
  const publish = async () => {
    const lp = room.localParticipant;
    if (!lp.permissions?.canPublish) return;
    cam ??= await LK.createLocalVideoTrack({ resolution: LK.VideoPresets43.h360.resolution });
    if (audio) mic ??= await LK.createLocalAudioTrack();
    for (const t of [cam, mic].filter(Boolean)) {
      if (lp.getTrackPublications().some(p => p.track === t)) continue;
      try { await lp.publishTrack(t, { source: t.kind === 'video' ? LK.Track.Source.Camera : LK.Track.Source.Microphone }); log('published ' + t.kind); } catch (e) { log('publish refused: ' + e.message); }
    }
  };
  const connect = async () => {
    room = new LK.Room({ dynacast: true, stopLocalTrackOnUnpublish: false, publishDefaults: { simulcast: true } });
    room.on(LK.RoomEvent.ParticipantPermissionsChanged, (_p, part) => { if (part === room.localParticipant) { log('permissions: publish=' + room.localParticipant.permissions?.canPublish); void publish(); } })
      .on(LK.RoomEvent.Disconnected, reason => { log('disconnected: ' + reason); setTimeout(() => void connect().catch(e => log('reconnect failed: ' + e.message)), 3000); });
    await room.connect(url, await window.__token(), { autoSubscribe: false });
    log('connected');
    await publish();
  };
  return connect();
}

(async () => {
  const info = botsOf(code.toUpperCase());
  if (!info.bots.length) { console.error(`Room ${code} has no bot seats. Add bots in the lobby first.`); process.exit(1); }
  console.log(`Room ${code.toUpperCase()} (${info.phase}): ${info.bots.length} camera bot(s): ${info.bots.map(b => b.name).join(', ')}. For ${minutes} min.`);
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const pages = [];
  for (const [i, bot] of info.bots.entries()) {
    const ctx = await browser.newContext();
    await simulate(ctx, { name: bot.name, colour: COLOURS[(i + 4) % COLOURS.length], permission: 'granted', cameras: [{ label: 'Bot camera', black: bot.name === black }] });
    let bridge;
    if (process.env.E2E_TURN_BRIDGE) {
      const tb = require('./turn-bridge.cjs');
      bridge = await tb.start({ turnHost: new URL(info.url).host.split('.')[0] + '.turn.livekit.cloud' });
      await ctx.addInitScript(tb.initScript, bridge.port);
    }
    // Any https origin will do: a secure context, so the page has `navigator.mediaDevices`.
    await ctx.route('https://bot.invalid/**', r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>camera bot</title>' }));
    const page = await ctx.newPage();
    page.on('console', m => { if (m.text().startsWith('[bot]')) console.log(`${bot.name}: ${m.text().slice(6)}`); });
    await page.exposeFunction('__token', async () => token(info.room, (botsOf(code.toUpperCase()).bots.find(b => b.identity === bot.identity) ?? bot)));
    await page.goto('https://bot.invalid/');
    await page.addScriptTag({ path: path.join(ROOT, 'node_modules/livekit-client/dist/livekit-client.umd.js') });
    await page.evaluate(botPage, { url: info.url, audio });
    pages.push({ bot, page, bridge });
  }
  if (flaky) {
    const f = pages.find(p => p.bot.name === flaky);
    if (!f?.bridge) console.log(`--flaky needs E2E_TURN_BRIDGE=1 and a bot named ${flaky}.`);
    else setInterval(() => { console.log(`${flaky}: network off for 20 s`); f.bridge.setDead(true); setTimeout(() => { f.bridge.setDead(false); console.log(`${flaky}: network back`); }, 20000); }, 120000);
  }
  const end = async () => { console.log('Camera bots leaving.'); await browser.close().catch(() => {}); process.exit(0); };
  process.on('SIGINT', end); process.on('SIGTERM', end);
  setTimeout(end, minutes * 60_000);
})().catch(e => { console.error(String(e)); process.exit(1); });
