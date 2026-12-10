/**
 * End-to-end check of sign-in (docs/auth.md), in a real browser against a LOCAL backend and `npm run dev`'s Vite:
 *
 *   node e2e/auth.cjs            needs AUTH_DEV_BYPASS=1 and placeholder GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET on the
 *                                local backend (docs/auth.md, "Local development")
 *
 * It checks that a signed-out visitor is stopped everywhere (pages and server), that "Continue with Google" leaves for
 * accounts.google.com with the right client id, redirect URI and state, that two development users can open, join
 * and play a short game, and that an assistant can be connected to an account (key and OAuth) by a signed-in person
 * only, and granted one table on the grant page. It
 * cannot complete a real Google sign-in: that needs the owner's credentials.
 */
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const envFile = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
const CONVEX = /VITE_CONVEX_URL=(.*)/.exec(envFile)[1].trim();
const SITE = /VITE_CONVEX_SITE_URL=(.*)/.exec(envFile)[1].trim();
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
const run = (id, token, code, args = {}) => {
  // A development user has no account to take a name from: for room.create and room.join, `name` is sent as `devName`.
  const { name, ...rest } = args;
  const seating = (id === 'room.create' || id === 'room.join') && typeof name === 'string';
  return call('mutation', 'commands:run', { id, ...(token ? { token } : {}), ...(code ? { code } : {}), args: seating ? rest : args, ...(seating ? { devName: name } : {}) });
};
const view = (token, code) => call('query', 'rooms:view', { code, ...(token ? { token } : {}) });
const refused = p => p.then(() => null, e => String(e.message));
const until = async (fn, ms = 30000, step = 300) => { const end = Date.now() + ms; let last; while (Date.now() < end) { last = await fn(); if (last) return last; await new Promise(r => setTimeout(r, step)); } return null; };
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) }); };
const tokenOf = page => page.evaluate(() => localStorage.getItem('cw.token'));
const rpc = (key, method, params = {}) => fetch(`${SITE}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });

(async () => {
  const status = await call('query', 'identity:status', {});
  console.log('server:', JSON.stringify(status));
  if (!status.devBypass || !status.google) { console.log('This check needs a local backend with AUTH_DEV_BYPASS=1 and placeholder Google variables (docs/auth.md).'); process.exit(2); }
  const browser = await chromium.launch();
  const person = async () => { const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const page = await ctx.newPage(); page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 300))); return { ctx, page }; };

  // A table to be invited to, made by a development user straight through the server.
  const hostToken = 'e2e-host-' + Math.random().toString(36).slice(2).padEnd(20, 'x');
  const { code: someRoom } = await run('room.create', hostToken, undefined, { name: 'Host' });

  console.log('\nA signed-out visitor');
  const out = await person();
  await out.page.goto(APP + '/');
  await out.page.waitForSelector('.sign-in');
  check('the front page shows the sign-in screen, not the table controls', (await out.page.locator('.home-panel').count()) === 0 && (await out.page.getByText('Continue with Google').count()) === 1);
  check('no account control is shown', (await out.page.locator('.account-button').count()) === 0);
  await shot(out.page, 'signed-out-home');
  await out.page.goto(APP + '/#/' + someRoom); await out.page.reload();
  await out.page.waitForSelector('.sign-in');
  check('an invite link shows the sign-in screen and names the room', (await out.page.locator('.sign-in').innerText()).includes(someRoom) && (await out.page.locator('.join-gate, .table').count()) === 0);
  await shot(out.page, 'signed-out-invite');
  await out.page.goto(APP + '/#/connect/cwq_not-a-real-request'); await out.page.reload();
  await out.page.waitForSelector('.sign-in');
  check('a request to connect an assistant shows the sign-in screen', (await out.page.locator('.consent').count()) === 0);
  check('the server refuses a signed-out command', /Sign in to play/.test(await refused(run('room.create', null, undefined, { name: 'Nobody' }))));
  check('the server refuses a signed-out join', /Sign in to play/.test(await refused(run('room.join', null, undefined, { code: someRoom, name: 'Nobody' }))));
  check('the server refuses a signed-out chat message', /Sign in to play/.test(await refused(run('chat.send', null, someRoom, { text: 'hi' }))));
  check('the server serves a signed-out caller no room', /Sign in to play/.test(await refused(view(null, someRoom))));
  check('the server serves a signed-out caller no list of rooms', /Sign in to play/.test(await refused(call('query', 'rooms:mine', {}))));

  console.log('\nContinue with Google (up to the redirect)');
  await out.page.goto(APP + '/#/' + someRoom); await out.page.reload();
  await out.page.waitForSelector('.sign-in');
  let google = null;
  await out.ctx.route('https://accounts.google.com/**', route => { google = new URL(route.request().url()); return route.fulfill({ status: 200, contentType: 'text/html', body: '<title>stand-in for Google</title>' }); });
  await out.page.getByText('Continue with Google').click();
  await until(() => google, 15000);
  const q = google?.searchParams;
  check('the browser is sent to accounts.google.com', google?.origin === 'https://accounts.google.com' && google.pathname === '/o/oauth2/v2/auth', google?.href.slice(0, 160));
  check('with the configured client id', !!q && q.get('client_id') === 'placeholder-client-id.apps.googleusercontent.com', q?.get('client_id'));
  check('with the backend\'s callback as redirect URI', !!q && q.get('redirect_uri') === `${SITE}/api/auth/google/callback`, q?.get('redirect_uri'));
  check('with a state, PKCE and the openid email profile scopes', !!q && (q.get('state') ?? '').length >= 16 && q.get('code_challenge_method') === 'S256' && ['openid', 'email', 'profile'].every(s => (q.get('scope') ?? '').split(' ').includes(s)), `state=${q?.get('state')} scope=${q?.get('scope')}`);
  check('a sign-in that would return to another site is refused', /allowedRedirectOrigins/.test(await refused(call('mutation', 'userAuth:startSignInWithGoogle', { redirectTo: 'https://evil.example/' }))));
  // A callback with a state nobody issued must not sign anyone in.
  const forged = await fetch(`${SITE}/api/auth/google/callback?code=forged&state=forged`, { redirect: 'manual' });
  check('a forged callback signs nobody in', forged.status === 400, `HTTP ${forged.status}`);
  check('completing a sign-in with a made-up code is refused', (await call('mutation', 'userAuth:completeSignInWithGoogle', { code: 'made-up', state: 'made-up' }).catch(e => ({ status: 'error', e }))).status === 'error');
  check('a token nobody issued is nobody', /Sign in to play|401|Could not|token/i.test(await fetch(`${CONVEX}/api/query`, { method: 'POST', headers: { 'content-type': 'application/json', Authorization: 'Bearer not.a.token' }, body: JSON.stringify({ path: 'rooms:mine', args: {}, format: 'json' }) }).then(r => r.text())));
  // Gone means answered like any unknown path: the web app where it is uploaded, the static host's 404 where not.
  const answer = async path => { const r = await fetch(`${SITE}${path}`); return `${r.status} ${r.headers.get('content-type')} ${await r.text()}`; };
  const [old, unknown] = [await answer('/api/auth/get-session'), await answer('/no/such/page')];
  check('the previous sign-in system\'s routes are gone (answered like any unknown path)', old === unknown, old.slice(0, 80));

  console.log('\nTwo development users open, join and play a table');
  const a = await person(), b = await person();
  await a.page.goto(APP + '/');
  await a.page.getByText('Continue as a development user').click();
  await a.page.waitForSelector('.home-panel');
  check('after signing in the front page offers a table, and the account control appears', (await a.page.locator('.account-button').count()) === 1);
  check('nobody is asked for a name: the front page has no name field', (await a.page.getByText('Your name').count()) === 0 && (await a.page.locator('.home-panel input:not(.code-input):not([type=checkbox])').count()) === 0);
  await a.page.getByText('Open a new table').click();
  await a.page.waitForSelector('.room-chip b');
  const code = (await a.page.locator('.room-chip b').innerText()).trim();
  const aTok = await tokenOf(a.page);
  check('the first user opened a table with one click', /^[A-Z]{4}$/.test(code), code);
  // Bo opens the invite link signed out, signs in, and lands in that room.
  await b.page.goto(APP + '/#/' + code);
  await b.page.waitForSelector('.sign-in');
  await b.page.getByText('Continue as a development user').click();
  await b.page.waitForSelector('.lobby .setup');
  check('the second user, signed out on the invite link, was taken through sign-in and seated in that room with nothing asked', (await b.page.locator('.room-chip b').innerText()).trim() === code && (await b.page.locator('.join-gate').count()) === 0);
  const bTok = await tokenOf(b.page);
  await a.page.locator('[data-command="room.addBot"]').first().click();
  await until(async () => (await view(aTok, code)).players.length === 3);
  const lobby = await view(bTok, code);
  check('the table has Dev 1 (host), Dev 2 and a bot, named by the server; each browser is its own player', lobby.players.length === 3 && lobby.me.name === 'Dev 2' && lobby.players.find(p => p.host)?.name === 'Dev 1', lobby.players.map(p => p.name).join(', '));
  // A name is not the player's to set: no control offers it and the server has no command for it.
  await b.page.locator('.account-button').click();
  check('nothing offers a change of name: not the account menu, not the lobby list', (await b.page.getByText(/change name|rename/i).count()) === 0);
  await b.page.keyboard.press('Escape');
  check('the server has no rename command, and create/join take no name', /Unknown command/.test(await refused(call('mutation', 'commands:run', { id: 'room.rename', token: bTok, code, args: { name: 'Bo' } }))) && !!(await refused(call('mutation', 'commands:run', { id: 'room.join', token: bTok, args: { code, name: 'Bo' } }))));
  check('a view carries no user id or token of anyone', !JSON.stringify(lobby).includes(aTok) && !JSON.stringify(lobby).includes(bTok));
  for (const [timer, seconds] of [['dusk', 10], ['day', 60], ['vote', 15]]) await run('setup.setTimer', aTok, code, { timer, seconds });
  await shot(a.page, 'lobby');
  await a.page.locator('[data-command="game.start"]').first().click();
  check('the night began for both', !!(await until(async () => (await view(bTok, code)).phase === 'night')) && !!(await a.page.waitForSelector('.phase-chip.phase-night', { timeout: 10000 })));
  check('day came', !!(await until(async () => (await view(aTok, code)).phase === 'day', 120000, 500)));
  await run('chat.send', aTok, code, { text: 'I am a plain Centaur, honest.' });
  check('the second user sees the first user\'s message in their browser', !!(await until(async () => (await b.page.getByText('I am a plain Centaur, honest.').count()) > 0, 10000)));
  for (const t of [aTok, bTok]) await refused(run('day.ready', t, code, { ready: true }));
  check('the vote opened', !!(await until(async () => (await view(aTok, code)).phase === 'vote', 90000, 500)));
  const seats = (await view(aTok, code)).players;
  const seatOf = name => seats.find(p => p.name === name).seat;
  await run('day.vote', aTok, code, { seat: seatOf('Dev 2') });
  await run('day.vote', bTok, code, { seat: seatOf('Dev 1') });
  check('the game ended with a result both can see', !!(await until(async () => (await view(bTok, code)).phase === 'ended', 30000)) && !!(await until(async () => (await a.page.locator('.phase-chip').innerText()).includes('Result'), 10000)));
  await shot(a.page, 'result');

  console.log('\nAssistants (MCP): only a signed-in player connects one');
  check('a signed-out caller cannot make a key', /Sign in to play/.test(await refused(run('connect.createKey', null, code, { scopes: ['grants:request'], label: 'x' }))));
  const { key } = await run('connect.createKey', bTok, undefined, { scopes: ['grants:request'], label: 'e2e key' });
  check('a signed-in player makes a key and it reaches /mcp', (await rpc(key, 'tools/list')).status === 200 && (await rpc(null, 'tools/list')).status === 401);
  const meta = await (await fetch(`${SITE}/.well-known/oauth-authorization-server`)).json();
  check('the assistants\' OAuth metadata still points at /oauth/*', meta.authorization_endpoint === `${SITE}/oauth/authorize` && meta.token_endpoint === `${SITE}/oauth/token` && meta.registration_endpoint === `${SITE}/oauth/register`);
  const prm = await (await fetch(`${SITE}/.well-known/oauth-protected-resource/mcp`)).json();
  check('the protected-resource metadata names /mcp and this server', prm.resource === `${SITE}/mcp` && prm.authorization_servers[0] === SITE);
  const redirectUri = 'http://localhost:53999/callback';
  const reg = await (await fetch(meta.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'e2e client', redirect_uris: [redirectUri] }) })).json();
  const b64 = buf => Buffer.from(buf).toString('base64url');
  const verifier = b64(require('crypto').randomBytes(32)), challenge = b64(require('crypto').createHash('sha256').update(verifier).digest());
  const authorize = `${meta.authorization_endpoint}?response_type=code&client_id=${reg.client_id}&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge=${challenge}&code_challenge_method=S256&scope=${encodeURIComponent('grants:request rooms:list')}&state=xyz`;
  // Signed out: the consent screen is never reached.
  const out2 = await person();
  await out2.page.goto(authorize);
  await out2.page.waitForSelector('.sign-in');
  const requestKey = /#\/connect\/(.+)$/.exec(out2.page.url())?.[1];
  check('signed out, the OAuth connect link leads to sign-in, not to the consent screen', !!requestKey && (await out2.page.locator('.consent').count()) === 0);
  await shot(out2.page, 'signed-out-connect');
  check('signed out, the server will not describe or approve the request', /Sign in to play/.test(await refused(call('query', 'rooms:connectRequest', { request: requestKey }))) && /Sign in to play/.test(await refused(run('connect.approve', null, undefined, { request: requestKey, scopes: ['grants:request'], completion: 'x'.repeat(43) }))));
  // ...and signing in from there lands on the consent screen for that same request.
  await out2.page.getByText('Continue as a development user').click();
  await out2.page.waitForSelector('.consent');
  check('after signing in from there, the same request\'s consent screen is shown', out2.page.url().endsWith(requestKey));
  // Signed in (Bo): approve, and the client gets a working token.
  let back = null;
  // Nothing listens at the client's redirect URI: the request for it is the evidence.
  b.page.on('request', r => { if (r.url().startsWith('http://localhost:53999/')) back = new URL(r.url()); });
  await b.page.goto(authorize);
  await b.page.waitForSelector('.consent .consent-actions');
  await shot(b.page, 'consent');
  await b.page.locator('.consent-actions .btn-primary').click();
  await until(() => back, 15000);
  check('a signed-in player approves and the client is handed a code', !!back?.searchParams.get('code') && back.searchParams.get('state') === 'xyz');
  const tok = await (await fetch(meta.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: back?.searchParams.get('code') ?? '', client_id: reg.client_id, redirect_uri: redirectUri, code_verifier: verifier }) })).json();
  const callTool = async (name, args) => (await (await rpc(tok.access_token, 'tools/call', { name, arguments: args })).json()).result;
  check('the access token is connected to the account, with what was granted and no room', tok.scope === 'grants:request rooms:list' && /pass "grant"/.test((await callTool('room_view', { compact: true }))?.content?.[0]?.text ?? ''));
  console.log('\nA grant to one table, approved on the grant page');
  const asked = (await callTool('grant_request', { room: code, permissions: ['play', 'chat'], reason: 'To play for you in the e2e test.' }))?.structuredContent?.data;
  check('grant_request gives a link to this site\'s grant page', !!asked?.url && asked.url.startsWith(APP + '/#/grant/'), JSON.stringify(asked).slice(0, 160));
  // Someone else (signed in as another account) opening the link cannot answer it.
  await a.page.goto(asked.url);
  await a.page.waitForSelector('.consent h1');
  check('another account opening the link is told it is not theirs', /another account/.test(await a.page.locator('.consent h1').innerText()));
  await b.page.goto(asked.url);
  await b.page.waitForSelector('.consent .consent-actions');
  await shot(b.page, 'grant');
  check('the grant page names the assistant, the table, and its words as its own', (await b.page.locator('.consent').innerText()).includes('e2e client') && (await b.page.locator('.consent').innerText()).includes(code) && (await b.page.locator('.untrusted').count()) === 1);
  // Grant play but not chat: untick "Talk for you".
  await b.page.getByRole('checkbox', { name: /Talk for you/ }).click();
  await b.page.locator('.consent-actions .btn-primary').click();
  await b.page.waitForSelector('text=Granted');
  const got = (await callTool('grant_await', { request: asked.request, seconds: 2 }))?.structuredContent?.data;
  check('the assistant collects the grant with what was granted', got?.status === 'granted' && JSON.stringify(got.permissions) === '["view","play"]', JSON.stringify(got).slice(0, 160));
  const seen = (await callTool('room_view', { compact: true, grant: got?.grant }))?.structuredContent?.data;
  check('with the grant it acts as that player at that table, and only as granted', seen?.you?.name === 'Dev 2' && seen?.room === code && /does not include "chat"/.test((await callTool('chat_send', { text: 'hi', grant: got?.grant }))?.content?.[0]?.text ?? ''));
  await b.page.goto(APP + '/#/' + code);
  await b.page.waitForSelector('.top-connect.is-on');
  await b.page.locator('.top-connect').click();
  await b.page.waitForSelector('.connect .conn');
  await shot(b.page, 'connect-dialog');
  await b.page.getByRole('button', { name: /^Revoke / }).click();
  await b.page.getByRole('button', { name: /Click again/ }).click();
  await until(async () => /does not work here/.test((await callTool('room_view', { grant: got?.grant }))?.content?.[0]?.text ?? ''), 10000);
  check('revoking the grant from the table stops it at once', /does not work here/.test((await callTool('room_view', { grant: got?.grant }))?.content?.[0]?.text ?? ''));
  await b.page.keyboard.press('Escape');

  console.log('\nSigning out');
  await b.page.goto(APP + '/#/' + code);
  await b.page.waitForSelector('.account-button');
  await b.page.locator('.account-button').click();
  await shot(b.page, 'account-menu');
  await b.page.getByRole('menuitem', { name: 'Sign out' }).click();
  await b.page.waitForSelector('.sign-in');
  check('signing out returns to the sign-in screen and forgets the identity', (await tokenOf(b.page)) === null && (await b.page.locator('.table').count()) === 0);
  check('the key Bo made keeps working (it is revoked in the app, not by signing out)', (await rpc(key, 'tools/list')).status === 200);

  await browser.close();
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
