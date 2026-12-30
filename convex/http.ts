/**
 * HTTP routes: the MCP server, the OAuth 2.1 authorization server that guards it (for AI assistants:
 * convex/mcpAuth.ts), and Better Auth's routes for people signing in with Google (convex/userAuth.ts). The two auth
 * systems share no path: the assistants' server owns /oauth/* and /.well-known/oauth-*, Better Auth owns /api/auth/*
 * and /.well-known/openid-configuration.
 *
 *   POST /mcp                                    the MCP server (convex/mcp.ts)
 *   GET  /.well-known/oauth-protected-resource   RFC 9728: where to get a token for /mcp
 *   GET  /.well-known/oauth-authorization-server RFC 8414: this server's endpoints
 *   POST /oauth/register                         RFC 7591: dynamic client registration (public clients)
 *   GET  /oauth/authorize                        starts a request, sends the person to the app's Connect page, where
 *                                                they connect the assistant to their account (no room: rooms take grants)
 *   GET  /oauth/complete                         after they answer there: back to the client with a code
 *   POST /oauth/token                            authorization_code (PKCE S256) and refresh_token
 *   POST /oauth/revoke                           RFC 7009
 *   GET|POST /api/auth/*                         Better Auth: Google sign-in, sessions, the Convex JWT and its keys
 *   GET  /.well-known/openid-configuration       Better Auth: redirects to its metadata under /api/auth/convex/
 *   GET  /*                                      everything else: the built web app (docs/deploy.md)
 */
import { httpRouter } from "convex/server";
import { registerStaticRoutes } from "@convex-dev/static-hosting";
import { httpAction } from "./_generated/server";
import { components, internal } from "./_generated/api";
import { ACCESS_SECONDS, askedScopes, s256, secret, sha256 } from "./mcpAuth";
import { SCOPE_ORDER } from "../shared/commands";
import { appUrl, mcpPreflight, notAllowed, post, site } from "./mcp";
import { GAME_RULES } from "./agent";
import { buildRequest, type AiTurnKind } from "../shared/ai";
import { authComponent, createAuth, trustedOrigins } from "./userAuth";

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS } });
const oauthError = (error: string, description: string, status = 400) => json({ error, error_description: description }, status);
const redirect = (to: string) => new Response(null, { status: 302, headers: { Location: to, "Cache-Control": "no-store" } });
/** The account permissions an assistant may ask for (shared/commands.ts AccountScope). Room access is never a scope: it is a grant. */
const SCOPES = SCOPE_ORDER;

const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
/** Schemes that are never a redirect target: they run code or reach places a browser should not be sent. */
const NEVER = ["http:", "javascript:", "data:", "file:", "vbscript:", "about:", "blob:", "ws:", "wss:", "ftp:", "chrome:", "view-source:"];
/**
 * Redirect URIs a client may register (RFC 8252 for native apps): https anywhere (claude.ai, ChatGPT, vscode.dev), http
 * on the loopback interface (Claude Code, MCP Inspector, VS Code), or a private-use scheme of a desktop app
 * (`cursor://…`, `vscode://…`). No fragment.
 */
export const redirectOk = (uri: string) => {
  try {
    const u = new URL(uri);
    if (u.hash) return false;
    if (u.protocol === "https:") return !!u.hostname;
    if (u.protocol === "http:") return LOOPBACK.includes(u.hostname);
    return /^[a-z][a-z0-9+.-]*:$/.test(u.protocol) && !NEVER.includes(u.protocol);
  } catch { return false; }
};
/** Whether `asked` is one of the registered redirect URIs: exactly, or for loopback http on any port (RFC 8252 7.3). */
export const redirectMatches = (registered: readonly string[], asked: string) => {
  if (registered.includes(asked)) return true;
  try {
    const a = new URL(asked);
    if (a.protocol !== "http:" || !LOOPBACK.includes(a.hostname)) return false;
    return registered.some(r => { try { const u = new URL(r); return u.protocol === "http:" && u.hostname === a.hostname && u.pathname === a.pathname && u.search === a.search; } catch { return false; } });
  } catch { return false; }
};
/** A page for the person in the browser (not JSON): what went wrong and what to do. */
const page = (title: string, text: string, status = 400) => new Response(
  `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title></head><body style="font:16px/1.5 system-ui,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem"><h1 style="font-size:1.4rem">${title}</h1><p>${text}</p><p><a href="${appUrl()}">Open Centaur Werewolf</a> (Assistants, in the header, shows how to connect one).</p></body></html>`,
  { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
/** Form-encoded or JSON bodies, as OAuth clients send either. */
async function fields(req: Request): Promise<Record<string, string>> {
  const text = await req.text();
  if ((req.headers.get("Content-Type") ?? "").includes("json")) { try { return JSON.parse(text); } catch { return {}; } }
  return Object.fromEntries(new URLSearchParams(text));
}

const http = httpRouter();
http.route({ path: "/mcp", method: "POST", handler: post });

/**
 * The external AI runner (sim/ai-runner.ts; convex/ai.ts): with a room's runner key it claims that room's pending AI
 * turns, each with its request built from the seat's own view (shared/ai.ts), and answers them.
 */
async function runnerRooms(ctx: Parameters<Parameters<typeof httpAction>[0]>[0], req: Request) {
  const key = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  return key ? ctx.runQuery(internal.ai.roomsForRunner, { keyHash: await sha256(key) }) : [];
}
http.route({ path: "/ai/turns", method: "POST", handler: httpAction(async (ctx, req) => {
  const rooms = await runnerRooms(ctx, req);
  if (!rooms.length) return json({ error: "unknown runner key" }, 401);
  const body = (await req.json().catch(() => ({}))) as { max?: number; heuristics?: string[]; format?: "conversation" | "agent" | "oneshot"; aids?: string[] };
  const claimed = await ctx.runMutation(internal.ai.claim, { rooms, by: "runner", max: body.max });
  const out = [];
  for (const c of claimed) {
    const view = await ctx.runQuery(internal.agent.view, { player: c.player, code: c.code, now: Date.now() });
    if (!view) continue;
    const request = buildRequest({ kind: c.kind as AiTurnKind, view: { ...view, powers: c.powers, ...(c.talkSeconds ? { table: { ...(view.table as object | undefined), timersSeconds: { ...((view.table as { timersSeconds?: object } | undefined)?.timersSeconds ?? {}), discussion: c.talkSeconds } } } : {}) }, ...(c.talkLeft !== undefined ? { talkLeft: c.talkLeft } : {}), rulesText: GAME_RULES, notes: c.notes, chatSeen: c.chatSeen, quiet: c.quiet, draft: c.draft, heuristics: body.heuristics, aids: body.aids, ...(body.format === "conversation" || body.format === "agent" ? { conversation: c.prior, scoreCard: body.format === "agent" } : {}) });
    out.push({ turn: c.turn, kind: c.kind, code: c.code, seat: c.seat, deadline: c.deadline, tier: c.tier, request });
  }
  return json({ turns: out });
}) });
http.route({ path: "/ai/answer", method: "POST", handler: httpAction(async (ctx, req) => {
  const rooms = await runnerRooms(ctx, req);
  if (!rooms.length) return json({ error: "unknown runner key" }, 401);
  const b = (await req.json().catch(() => null)) as { turn: string; answer: unknown; chatSeen: number; meta?: unknown; error?: string; sent?: string; reply?: unknown; seatBlock?: string } | null;
  if (!b?.turn) return json({ error: "no turn" }, 400);
  const report = await ctx.runQuery(internal.ai.turnRoom, { turn: b.turn });
  if (!report || !(rooms as string[]).includes(report)) return json({ error: "not a turn of your rooms" }, 403);
  return json(await ctx.runMutation(internal.ai.answer, { turn: b.turn as never, answer: b.answer ?? null, chatSeen: b.chatSeen ?? 0, meta: b.meta, ...(b.error ? { error: b.error } : {}), ...(typeof b.sent === "string" && b.reply != null ? { sent: b.sent, reply: b.reply, seatBlock: typeof b.seatBlock === "string" ? b.seatBlock : undefined } : {}) }));
}) });
http.route({ path: "/ai/log", method: "POST", handler: httpAction(async (ctx, req) => {
  const rooms = await runnerRooms(ctx, req);
  if (!rooms.length) return json({ error: "unknown runner key" }, 401);
  const log = await ctx.runQuery(internal.ai.finishedLog, { rooms });
  return log ? json({ log }) : json({ error: "no finished game with only AI players" }, 404);
}) });
http.route({ path: "/mcp", method: "GET", handler: notAllowed });
http.route({ path: "/mcp", method: "DELETE", handler: notAllowed });

const resource = httpAction(async () => json({ resource: `${site()}/mcp`, authorization_servers: [site()], bearer_methods_supported: ["header"], scopes_supported: SCOPES, resource_name: "Centaur Werewolf" }));
http.route({ path: "/.well-known/oauth-protected-resource", method: "GET", handler: resource });
http.route({ path: "/.well-known/oauth-protected-resource/mcp", method: "GET", handler: resource });
http.route({
  path: "/.well-known/oauth-authorization-server", method: "GET",
  handler: httpAction(async () => json({
    issuer: site(), authorization_endpoint: `${site()}/oauth/authorize`, token_endpoint: `${site()}/oauth/token`, registration_endpoint: `${site()}/oauth/register`, revocation_endpoint: `${site()}/oauth/revoke`,
    response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: SCOPES, authorization_response_iss_parameter_supported: true,
  })),
});

http.route({
  path: "/oauth/register", method: "POST",
  handler: httpAction(async (ctx, req) => {
    let body: { redirect_uris?: unknown; client_name?: unknown };
    try { body = await req.json(); } catch { return oauthError("invalid_client_metadata", "The body must be JSON."); }
    const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.filter((u): u is string => typeof u === "string") : [];
    if (uris.length < 1 || uris.length > 10 || !uris.every(redirectOk)) return oauthError("invalid_redirect_uri", `Give 1 to 10 redirect URIs, each https, http on localhost / 127.0.0.1 / [::1], or an app's own scheme (like cursor://), with no fragment.${uris.length ? ` Refused: ${uris.filter(u => !redirectOk(u)).join(", ").slice(0, 300)}` : ""}`);
    const name = typeof body.client_name === "string" && body.client_name.trim() ? body.client_name.trim().slice(0, 80) : "An MCP client";
    const metaHash = await sha256(JSON.stringify([name, [...uris].sort()]));
    const clientId = await ctx.runMutation(internal.mcpAuth.registerClient, { name, redirectUris: uris, metaHash, clientId: `cwo_${metaHash.slice(0, 32)}` });
    return json({ client_id: clientId, client_name: name, redirect_uris: uris, token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], scope: SCOPES.join(" ") }, 201);
  }),
});

http.route({
  path: "/oauth/authorize", method: "GET",
  handler: httpAction(async (ctx, req) => {
    const q = new URL(req.url).searchParams;
    const client = await ctx.runQuery(internal.mcpAuth.client, { clientId: q.get("client_id") ?? "" });
    const redirectUri = q.get("redirect_uri") ?? "";
    // Until the client and its redirect URI are known to match, nothing is redirected anywhere: the person is shown why.
    if (!client) return page("Your assistant needs to connect again", "This server does not know the assistant that sent you here (its registration is unknown, perhaps because the server's data was reset). In your assistant, remove the Centaur Werewolf connector and add it again with the same URL, then connect.");
    if (!redirectMatches(client.redirectUris, redirectUri)) return page("This sign-in link does not match its assistant", "The assistant asked to send you back to an address it did not register. Nothing was connected. In your assistant, remove the Centaur Werewolf connector and add it again, then connect.");
    const back = (error: string, description: string) => { const u = new URL(redirectUri); u.searchParams.set("error", error); u.searchParams.set("error_description", description); if (q.get("state")) u.searchParams.set("state", q.get("state")!); u.searchParams.set("iss", site()); return redirect(u.toString()); };
    if (q.get("response_type") !== "code") return back("unsupported_response_type", "Only the code flow is supported.");
    const challenge = q.get("code_challenge") ?? "";
    if (q.get("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) return back("invalid_request", "PKCE with S256 is required.");
    const resourceAsked = q.get("resource");
    if (resourceAsked && ![site(), `${site()}/mcp`].includes(resourceAsked.replace(/\/$/, ""))) return back("invalid_target", "This server issues tokens for its own /mcp only.");
    const key = secret("cwq");
    await ctx.runMutation(internal.mcpAuth.startRequest, { keyHash: await sha256(key), clientId: client.clientId, clientName: client.name, redirectUri, state: q.get("state") ?? undefined, challenge, scopes: askedScopes(q.get("scope")) });
    return redirect(`${appUrl()}/#/connect/${key}`);
  }),
});

http.route({
  path: "/oauth/complete", method: "GET",
  handler: httpAction(async (ctx, req) => {
    const q = new URL(req.url).searchParams;
    const code = secret("cwc");
    const r = await ctx.runMutation(internal.mcpAuth.releaseCode, { keyHash: await sha256(q.get("request") ?? ""), completionHash: await sha256(q.get("completion") ?? ""), codeHash: await sha256(code) });
    if ("error" in r) return r.error === "wrong_browser"
      ? page("Answered in another browser", "This request to connect was answered in a different browser, so it can only finish there. To start over, connect again from your assistant.", 403)
      : page("This request has expired or was already used", "Requests to connect last ten minutes and can be used once. If your assistant does not show as connected, start again from your assistant (its connector settings: Connect).", 410);
    const u = new URL(r.redirectUri);
    if ("denied" in r) u.searchParams.set("error", "access_denied"); else u.searchParams.set("code", code);
    if (r.state) u.searchParams.set("state", r.state);
    u.searchParams.set("iss", site());
    return redirect(u.toString());
  }),
});

http.route({
  path: "/oauth/token", method: "POST",
  handler: httpAction(async (ctx, req) => {
    const f = await fields(req);
    const access = secret("cwa"), refresh = secret("cwr");
    const hashes = { accessHash: await sha256(access), refreshHash: await sha256(refresh) };
    let r: { error: string } | { scope: string };
    if (f.grant_type === "authorization_code") {
      const missing = ["code", "code_verifier", "client_id", "redirect_uri"].filter(k => !f[k]);
      if (missing.length) return oauthError("invalid_request", `Missing: ${missing.join(", ")}. This server needs the authorization code flow with PKCE (S256) and the same redirect_uri as the authorize request.`);
      r = await ctx.runMutation(internal.mcpAuth.exchangeCode, { codeHash: await sha256(f.code), clientId: f.client_id, redirectUri: f.redirect_uri, challenge: await s256(f.code_verifier), ...hashes });
    } else if (f.grant_type === "refresh_token") {
      if (!f.refresh_token || !f.client_id) return oauthError("invalid_request", "refresh_token and client_id are required.");
      r = await ctx.runMutation(internal.mcpAuth.refresh, { refreshHash: await sha256(f.refresh_token), clientId: f.client_id, accessHash: hashes.accessHash, newRefreshHash: hashes.refreshHash });
    } else return oauthError("unsupported_grant_type", "Use authorization_code or refresh_token.");
    if ("error" in r) return oauthError(r.error, f.grant_type === "refresh_token"
      ? "This refresh token is unknown, expired or revoked (the person may have disconnected this assistant, or it was connected before 9 Dec 2026 when connections were per seat). Sign in again: start the authorization flow from the beginning."
      : "This authorization code is unknown, expired (codes last one minute), already used, or was issued for another client, redirect_uri or PKCE verifier. Start the authorization flow again.");
    return json({ access_token: access, token_type: "Bearer", expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: r.scope });
  }),
});

http.route({
  path: "/oauth/revoke", method: "POST",
  handler: httpAction(async (ctx, req) => {
    const f = await fields(req);
    if (f.token) await ctx.runMutation(internal.mcpAuth.revokeByToken, { hash: await sha256(f.token) });
    return json({});
  }),
});

const preflight = httpAction(async () => new Response(null, { status: 204, headers: CORS }));
for (const path of ["/oauth/register", "/oauth/token", "/oauth/revoke", "/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-authorization-server"]) http.route({ path, method: "OPTIONS", handler: preflight });
http.route({ path: "/mcp", method: "OPTIONS", handler: mcpPreflight });

// Sign-in for people (Better Auth). Lazy: Better Auth is not built while the routes are registered, so a deployment
// that lacks its variables still deploys and the app can say "sign-in is not configured". CORS is for local
// development, where the app (Vite) is on another origin; only the app's own origin is allowed.
authComponent.registerRoutesLazy(http, createAuth, { cors: true, trustedOrigins: trustedOrigins() });

// The web app itself, uploaded by `npx @convex-dev/static-hosting upload`. A catch-all: the exact routes above win.
registerStaticRoutes(http, components.staticHosting);

export default http;
