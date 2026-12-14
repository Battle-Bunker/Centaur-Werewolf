/**
 * An AI assistant connects and plays a whole game over MCP, as a real MCP client would, from a fresh account:
 *
 *   discovery (401 → protected-resource metadata → authorization-server metadata) → dynamic client registration →
 *   authorize → the person approves on the Connect page in a browser → token → refresh → initialize, tools/list →
 *   room_create → grant_request → the person approves on the grant page → grant_await → room_view → the assistant
 *   hosts: adds practice bots, sets the timers, starts → plans its night, readies, talks, votes → the result.
 *
 * It also registers the redirect URIs of common clients, and checks that what a client is told when something fails
 * says what to do next. Every step prints PASS or FAIL; the exit code is the number of failures.
 *
 *   CONVEX_AGENT_MODE=anonymous npx convex dev          # a local backend
 *   npx convex env set AUTH_DEV_BYPASS 1                # development users (docs/auth.md)
 *   npx convex env set SITE_URL http://localhost:5177   # only if Vite is not on :5173; then also E2E_APP=http://localhost:5177
 *   npx vite                                            # the app
 *   node e2e/mcp-connect.cjs
 */
const { chromium } = require('playwright');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const env = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
const SITE = (/VITE_CONVEX_SITE_URL=(.*)/.exec(env)?.[1] ?? '').trim() || (/VITE_CONVEX_URL=(.*)/.exec(env)[1].trim().replace(/:(\d+)$/, (_, p) => ':' + (Number(p) + 1)));
const APP = process.env.E2E_APP || 'http://localhost:5173';
const SHOTS = process.env.E2E_SHOTS;

let failures = 0;
const check = (what, ok, detail) => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${!ok && detail ? `\n     ${detail}` : ''}`); return ok; };
const until = async (f, ms = 15000, every = 250) => { const end = Date.now() + ms; for (;;) { const v = await f(); if (v || Date.now() > end) return v; await new Promise(r => setTimeout(r, every)); } };
const b64 = buf => Buffer.from(buf).toString('base64url');
const form = (url, fields) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** One MCP client: a bearer token and a JSON-RPC id counter. */
function client(getToken) {
  let id = 0;
  const rpc = async (method, params) => {
    const r = await fetch(`${SITE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${getToken()}`, 'mcp-protocol-version': '2025-06-18' }, body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }) });
    return { status: r.status, body: r.status === 200 ? await r.json() : await r.text(), headers: r.headers };
  };
  /** A tool's data, or { error: text } when it answered with isError. */
  const tool = async (name, args = {}) => {
    const r = await rpc('tools/call', { name, arguments: args });
    if (r.status !== 200) return { error: `HTTP ${r.status}: ${String(r.body).slice(0, 200)}` };
    const res = r.body.result;
    if (!res) return { error: JSON.stringify(r.body.error) };
    return res.isError ? { error: res.content?.[0]?.text ?? '' } : res.structuredContent?.data;
  };
  return { rpc, tool };
}

(async () => {
  console.log(`Backend ${SITE}, app ${APP}\n`);
  console.log('Discovery, as a client that was given only the URL');
  const first = await fetch(`${SITE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '0' } } }) });
  const www = first.headers.get('www-authenticate') ?? '';
  const prmUrl = /resource_metadata="([^"]+)"/.exec(www)?.[1];
  check('an unauthenticated call is told where to sign in (401 + resource_metadata)', first.status === 401 && !!prmUrl, `${first.status} ${www}`);
  const firstBody = await first.json().catch(() => ({}));
  check('...and the 401 body says what to do in words', /connector|sign in|key/i.test(firstBody.message ?? ''), JSON.stringify(firstBody));
  const prm = await (await fetch(prmUrl)).json();
  check('the protected-resource metadata names this /mcp and its authorization server', prm.resource === `${SITE}/mcp` && prm.authorization_servers?.[0] === SITE, JSON.stringify(prm));
  const meta = await (await fetch(`${prm.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json();
  check('the authorization-server metadata has registration, PKCE S256 and public clients', !!meta.registration_endpoint && meta.code_challenge_methods_supported?.includes('S256') && meta.token_endpoint_auth_methods_supported?.includes('none'));
  const pre = await fetch(`${SITE}/mcp`, { method: 'OPTIONS', headers: { origin: 'http://localhost:6274', 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization, content-type, mcp-protocol-version' } });
  check('a browser-based client (MCP Inspector) passes the CORS preflight for /mcp', pre.status === 204 && /authorization/i.test(pre.headers.get('access-control-allow-headers') ?? ''), `${pre.status}`);

  console.log('\nRedirect URIs of common clients are accepted at registration');
  const register = (name, uris) => fetch(meta.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: name, redirect_uris: uris, grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }) });
  const CLIENTS = {
    'claude.ai and Claude Desktop': ['https://claude.ai/api/mcp/auth_callback'],
    'claude.com': ['https://claude.com/api/mcp/auth_callback'],
    'ChatGPT': ['https://chatgpt.com/connector_platform_oauth_redirect'],
    'Claude Code (loopback)': ['http://localhost:54212/callback'],
    'MCP Inspector': ['http://localhost:6274/oauth/callback', 'http://localhost:6274/oauth/callback/debug'],
    'VS Code': ['http://127.0.0.1:33418', 'https://vscode.dev/redirect'],
    'Cursor (private-use scheme)': ['cursor://anysphere.cursor-retrieval/oauth/user-centaur-werewolf/callback'],
  };
  for (const [name, uris] of Object.entries(CLIENTS)) { const r = await register(name, uris); check(`${name}: ${uris[0]}`, r.status === 201, `${r.status} ${await r.text()}`); }
  for (const bad of ['javascript:alert(1)', 'http://evil.example/cb', 'data:text/html,x']) { const r = await register('bad', [bad]); check(`refused: ${bad}`, r.status === 400); }
  const badReg = await (await register('bad', ['http://evil.example/cb'])).json();
  check('a refused registration says which URIs are allowed', /https|loopback/.test(badReg.error_description ?? ''), JSON.stringify(badReg));

  // ── The person: a fresh development user, signed in in a browser ──
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const personToken = 'mcp-e2e-' + crypto.randomBytes(12).toString('hex');
  await ctx.addInitScript(t => { try { localStorage.setItem('cw.token', t); } catch {} }, personToken);
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('[pageerror]', String(e).slice(0, 300)));
  const shot = async name => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `mcp-${name}.png`), fullPage: true }); };

  console.log('\nOAuth: claude.ai\'s registration reaches the Connect page');
  const claudeReg = await (await register('Claude', CLIENTS['claude.ai and Claude Desktop'])).json();
  const pkce = () => { const verifier = b64(crypto.randomBytes(32)); return { verifier, challenge: b64(crypto.createHash('sha256').update(verifier).digest()) }; };
  const authorizeUrl = (clientId, redirect, challenge, state) => `${meta.authorization_endpoint}?${new URLSearchParams({ response_type: 'code', client_id: clientId, redirect_uri: redirect, code_challenge: challenge, code_challenge_method: 'S256', state, scope: prm.scopes_supported.join(' '), resource: prm.resource })}`;
  await page.goto(authorizeUrl(claudeReg.client_id, CLIENTS['claude.ai and Claude Desktop'][0], pkce().challenge, 'claude-state'));
  await page.waitForSelector('.consent .consent-actions', { timeout: 20000 });
  check('the Connect page names the client and where it sends you back', (await page.locator('.consent').innerText()).includes('Claude') && (await page.locator('.consent').innerText()).includes('claude.ai'));
  await shot('consent');

  // The rest of the flow with a loopback redirect, as Claude Code does (nothing listens there: the browser's request
  // for it is the evidence, so no code is ever sent to a real site).
  console.log('\nOAuth: approve in the browser, code, token, refresh');
  const redirectUri = CLIENTS['Claude Code (loopback)'][0];
  const reg = await (await register('Claude', [redirectUri])).json();
  const { verifier, challenge } = pkce(), state = b64(crypto.randomBytes(12));
  // A loopback client may come back on another port than it registered (RFC 8252 7.3).
  const otherPort = redirectUri.replace('54212', '54213');
  let back = null;
  page.on('request', r => { if (r.url().startsWith(otherPort)) back = new URL(r.url()); });
  await page.goto(authorizeUrl(reg.client_id, otherPort, challenge, state));
  await page.waitForSelector('.consent .consent-actions', { timeout: 20000 });
  await page.locator('.consent-actions .btn-primary').click();
  await until(() => back, 20000);
  check('approving sends the browser back to the client (on its new loopback port) with a code, the state and the issuer', !!back?.searchParams.get('code') && back.searchParams.get('state') === state && back.searchParams.get('iss') === SITE, back?.href ?? page.url());
  const tok = await (await form(meta.token_endpoint, { grant_type: 'authorization_code', code: back?.searchParams.get('code') ?? '', client_id: reg.client_id, redirect_uri: otherPort, code_verifier: verifier, resource: prm.resource })).json();
  check('the code is exchanged for an access and a refresh token', !!tok.access_token && !!tok.refresh_token && tok.token_type === 'Bearer', JSON.stringify(tok).slice(0, 200));
  const fresh = await (await form(meta.token_endpoint, { grant_type: 'refresh_token', refresh_token: tok.refresh_token, client_id: reg.client_id })).json();
  check('the refresh token gives a new access token', !!fresh.access_token && fresh.access_token !== tok.access_token, JSON.stringify(fresh).slice(0, 200));
  let access = fresh.access_token;
  const old = await client(() => tok.access_token).rpc('tools/list');
  check('the replaced access token is refused with invalid_token, so the client refreshes or signs in again', old.status === 401 && /invalid_token/.test(old.headers.get('www-authenticate') ?? ''), `${old.status} ${old.headers.get('www-authenticate')}`);

  console.log('\nMCP: initialize, tools, the account');
  const mcp = client(() => access);
  const init = await mcp.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'e2e', version: '0' } });
  check('initialize answers with instructions that explain grants', init.status === 200 && /grant_request/.test(init.body.result?.instructions ?? ''), JSON.stringify(init.body).slice(0, 200));
  const initNew = await mcp.rpc('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'e2e', version: '0' } });
  check('a client on a newer protocol version is answered with one this server speaks', VERSIONS_OK(initNew.body.result?.protocolVersion), JSON.stringify(initNew.body.result?.protocolVersion));
  const note = await fetch(`${SITE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${access}` }, body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) });
  check('notifications/initialized is accepted (202)', note.status === 202);
  const get = await fetch(`${SITE}/mcp`, { headers: { accept: 'text/event-stream', authorization: `Bearer ${access}` } });
  check('GET /mcp (no SSE stream) answers 405, as the spec allows', get.status === 405);
  const list = await mcp.rpc('tools/list');
  const names = (list.body.result?.tools ?? []).map(t => t.name);
  check(`tools/list (${names.length} tools) has the account and room tools`, ['account_view', 'grant_request', 'grant_await', 'room_create', 'room_view', 'night_planStep', 'day_vote', 'game_start'].every(n => names.includes(n)), names.join(' '));
  const acct = await mcp.tool('account_view');
  check('account_view: the connection, its permissions, no grants yet', acct?.connection === 'Claude' && Array.isArray(acct.grants) && acct.grants.length === 0, JSON.stringify(acct));
  const noGrant = await mcp.tool('room_view', {});
  check('a room tool with no grant says how to get one', /grant_request/.test(noGrant.error ?? ''), noGrant.error);
  const rooms0 = await mcp.tool('rooms_list');
  check('rooms_list works for a fresh account', !rooms0?.error, JSON.stringify(rooms0).slice(0, 200));

  console.log('\nThe assistant opens a table, asks for a grant, the person approves');
  const made = await mcp.tool('room_create', {});
  const code = made?.code;
  check('room_create opens a table with the person as host', !!code, JSON.stringify(made));
  const bogus = await mcp.tool('grant_request', { room: 'ZZZZ', permissions: ['play'] });
  check('grant_request for a room that does not exist says so', /no room/i.test(bogus.error ?? ''), JSON.stringify(bogus));
  const asked = await mcp.tool('grant_request', { room: code, permissions: ['view', 'play', 'chat', 'host'], reason: 'To host and play a test game for you.' });
  check('grant_request gives a link to the grant page and says what to do next', asked?.url?.startsWith(`${APP}/#/grant/`) && /grant_await/.test(asked.next ?? ''), JSON.stringify(asked));
  const pending = await mcp.tool('grant_await', { request: asked.request, seconds: 1 });
  check('grant_await before an answer: pending, and what to do', pending?.status === 'pending' && /link/.test(pending.next ?? ''), JSON.stringify(pending));
  await page.goto(asked.url);
  await page.waitForSelector('.consent .consent-actions', { timeout: 20000 });
  await shot('grant');
  check('the grant page names the table and the assistant', (await page.locator('.consent').innerText()).includes(code) && (await page.locator('.consent').innerText()).includes('Claude'));
  await page.locator('.consent-actions .btn-primary').click();
  await page.waitForSelector('text=Granted', { timeout: 15000 });
  const got = await mcp.tool('grant_await', { request: asked.request, seconds: 2 });
  check('grant_await hands over the code with all four permissions', got?.status === 'granted' && ['view', 'play', 'chat', 'host'].every(p => got.permissions.includes(p)), JSON.stringify(got));
  const grant = got.grant;
  const g = (args = {}) => ({ ...args, grant });
  const twice = await mcp.tool('grant_await', { request: asked.request });
  check('a second grant_await says it was already handed out', twice?.status === 'collected');
  const byRoom = await mcp.tool('room_view', { grant: code, compact: true });
  check('a new chat that lost the code: the room code works as the grant', byRoom?.room === code, JSON.stringify(byRoom).slice(0, 200));
  const askedAgain = await mcp.tool('grant_request', { room: code, permissions: ['play', 'chat'] });
  check('asking again for a grant it holds needs no approval', askedAgain?.alreadyGranted === true && askedAgain.room === code, JSON.stringify(askedAgain).slice(0, 200));

  console.log('\nThe person grants a table to an assistant from the app, without a request');
  const CONVEX_URL = /VITE_CONVEX_URL=(.*)/.exec(env)[1].trim();
  const made2 = await (await fetch(`${CONVEX_URL}/api/mutation`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path: 'commands:run', args: { id: 'connect.createKey', token: personToken, args: { scopes: ['grants:request', 'rooms:list'], label: 'Second assistant' } }, format: 'json' }) })).json();
  const second = client(() => made2.value.key);
  const before = await second.tool('room_view', { grant: code });
  check('a connected assistant without a grant there is told how to get one', /holds no grant for room/.test(before.error ?? ''), JSON.stringify(before).slice(0, 200));
  await page.goto(`${APP}/#/${code}`);
  await page.locator('.top-connect').click();
  const give = page.getByRole('button', { name: `Let Second assistant play for you at ${code}` });
  await give.waitFor({ timeout: 15000 });
  await shot('give-here');
  await give.click();
  const after = await until(async () => { const r = await second.tool('room_view', { grant: code, compact: true }); return r?.room === code ? r : null; }, 10000);
  check('"Let it play here" in the Assistants dialog: the assistant plays there by the room code', !!after);
  const acct2 = await second.tool('account_view');
  check('account_view lists the table and says to pass its code', acct2?.grants?.[0]?.room === code && /room code/.test(acct2.howToUse ?? ''), JSON.stringify(acct2).slice(0, 300));
  await page.keyboard.press('Escape');

  console.log('\nThe assistant hosts and plays one whole game');
  const rules = await mcp.tool('rules_read', g());
  check('rules_read with the grant describes this table', !rules?.error && !!rules?.thisTable, JSON.stringify(rules).slice(0, 200));
  let v = await mcp.tool('room_view', g());
  check('room_view: the seat, the room, the lobby', v?.room === code && v?.phase === 'lobby' && !!v?.you, JSON.stringify(v).slice(0, 300));
  for (let i = 0; i < 4; i++) { const r = await mcp.tool('room_addBot', g()); if (r?.error) { check('room_addBot', false, r.error); break; } }
  for (const [timer, seconds] of [['dusk', 10], ['day', 30], ['vote', 15]]) { const r = await mcp.tool('setup_setTimer', g({ timer, seconds })); if (r?.error) check(`setup_setTimer ${timer} ${seconds}`, false, r.error); }
  let start = await mcp.tool('game_start', g());
  if (start?.error) { console.log('     game_start first refused:', start.error); const rec = await mcp.tool('setup_useRecommended', g()); if (rec?.error) console.log('     setup_useRecommended:', rec.error); start = await mcp.tool('game_start', g()); }
  check('game_start (host grant) deals', !start?.error, start?.error);
  // Up to three games, until its card had a night step to plan (some cards act automatically).
  const said = { chat: 0, vote: false, planned: 0, games: 0 };
  const phases = new Set();
  for (let game = 1; game <= 3; game++) {
    said.games = game; said.nightDone = false; said.chatted = false; said.voted = false; said.readied = false;
    if (game > 1) { const r = await mcp.tool('game_playAgain', g()); if (r?.error) { check('game_playAgain', false, r.error); break; } const st = await mcp.tool('game_start', g()); if (st?.error) { check('game_start again', false, st.error); break; } }
    for (let rounds = 0; rounds < 200; rounds++) {
      v = await mcp.tool('room_view', g());
      if (v?.error) { check('room_view during the game', false, v.error); break; }
      phases.add(v.phase);
      if (v.phase === 'ended') break;
      if (v.phase === 'night' && !said.nightDone) {
        // A rule for each step it has, with the first legal targets the view offers, then ready.
        for (const step of (v.yourNightSteps ?? []).filter(st => /NO RULE/.test(st.status ?? ''))) {
          const pick = step.choices?.find(c => c.kind === 'pick'), name = step.choices?.find(c => c.kind === 'name');
          const role = step.legalRoles?.[0]?.id;
          const decision = pick ? { kind: 'pick', targets: pick.legalTargets.slice(0, pick.targetsNeeded).map(t => t.slot), ...(role ? { role } : {}) } : name ? { kind: 'name', role } : { kind: step.choices?.[0]?.kind ?? 'do' };
          const r = await mcp.tool('night_planStep', g({ step: step.step, ...(step.as ? { as: step.as } : {}), plan: { branches: [], otherwise: decision } }));
          if (!r?.error) said.planned++; else console.log(`     night_planStep ${step.step}: ${r.error}`);
        }
        console.log(`     game ${game}: steps: ${(v.yourNightSteps ?? []).map(st => `${st.step} (${st.status.slice(0, 22)})`).join(', ') || 'none'}`);
        const r = await mcp.tool('night_ready', g({ ready: true }));
        if (r?.error) console.log('     night_ready:', r.error);
        said.nightDone = true;
      }
      if (v.phase === 'day' && !said.chatted) { const r = await mcp.tool('chat_send', g({ text: 'Hello from the e2e assistant. I have nothing to claim yet.' })); if (!r?.error) { said.chat++; said.chatted = true; } else console.log('     chat_send:', r.error); }
      if (v.phase === 'day' && said.chatted && !said.readied) { const r = await mcp.tool('day_ready', g({ ready: true })); if (!r?.error) said.readied = true; else console.log('     day_ready:', r.error); }
      if (v.phase === 'vote' && !said.voted) {
        const target = (v.players ?? []).find(p => p.seat !== v.you?.seat && typeof p.seat === 'number')?.seat;
        const r = await mcp.tool('day_vote', g({ seat: target }));
        if (!r?.error) { said.voted = true; said.vote = true; } else console.log('     day_vote:', r.error);
      }
      await mcp.tool('room_wait', g({ version: v.version, seconds: 4 }));
      // Refresh the access token once mid-game, as a client does when it expires: the grant keeps working.
      if (game === 1 && rounds === 1) { const r = await (await form(meta.token_endpoint, { grant_type: 'refresh_token', refresh_token: fresh.refresh_token, client_id: reg.client_id })).json(); if (r.access_token) access = r.access_token; check('refreshing mid-game keeps the grant working', !!r.access_token); }
    }
    console.log(`     game ${game}: phases ${[...phases].join(' → ')}; night rules written so far ${said.planned}; voted ${said.voted}`);
    if (v?.phase !== 'ended' || said.planned > 0) break;
  }
  check('the game reached its end', v?.phase === 'ended', `last phase ${v?.phase}`);
  check('it planned its night, talked and voted over MCP', said.planned > 0 && said.chat > 0 && said.vote, JSON.stringify(said));
  check('the result is visible to it', !!v?.result, Object.keys(v ?? {}).join(','));
  await shot('ended');

  console.log('\nWhat a client is told when something goes wrong');
  const released = await mcp.tool('grant_release', { grant });
  const dead = await mcp.tool('room_view', g());
  check('a released grant is dead, and the error says to ask again', released?.released === true && /grant_request/.test(dead.error ?? ''), dead.error);
  const unknownClient = await fetch(`${meta.authorization_endpoint}?response_type=code&client_id=cwo_nope&redirect_uri=${encodeURIComponent(redirectUri)}&code_challenge=${pkce().challenge}&code_challenge_method=S256`, { redirect: 'manual' });
  const unknownText = await unknownClient.text();
  check('authorize with an unknown client tells the person to remove and add the connector again', unknownClient.status === 400 && /remove|add it again|reconnect/i.test(unknownText), unknownText.slice(0, 300));
  const again = await (await form(meta.token_endpoint, { grant_type: 'authorization_code', code: back?.searchParams.get('code') ?? '', client_id: reg.client_id, redirect_uri: otherPort, code_verifier: verifier })).json();
  check('a code presented twice is refused, saying what to do, and kills what it produced', again.error === 'invalid_grant' && /again/i.test(again.error_description ?? '') && (await mcp.rpc('tools/list')).status === 401, JSON.stringify(again));
  await fetch(meta.revocation_endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: access }) });
  const revoked = await mcp.rpc('tools/list');
  check('a revoked connection gets 401 invalid_token with a message saying how to reconnect', revoked.status === 401 && /invalid_token/.test(revoked.headers.get('www-authenticate') ?? '') && /connect/i.test(String(revoked.body)), `${revoked.status} ${revoked.body}`);

  await browser.close();
  console.log(failures ? `\n${failures} failed` : '\nAll passed');
  process.exit(failures);
})().catch(e => { console.error(e); process.exit(99); });

function VERSIONS_OK(v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v); }
