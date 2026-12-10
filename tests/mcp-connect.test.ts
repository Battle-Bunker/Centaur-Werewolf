// @vitest-environment edge-runtime
/**
 * Connecting an MCP client, as the common assistants do it (docs/connect-an-assistant.md): the redirect URIs they
 * register, loopback clients coming back on another port, a browser-based client's CORS, and what a client (or the
 * person in the browser) is told when something does not work, so it knows what to do next.
 */
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, test } from "vitest";
import { api } from "../convex/_generated/api";
import schema from "../convex/schema";
import { redirectMatches, redirectOk } from "../convex/http";

const modules = import.meta.glob("../convex/**/*.ts");
const ada = { subject: "user-ada", name: "Ada Lovelace" };
type T = ReturnType<typeof convexTest>;
beforeEach(() => { process.env.CONVEX_SITE_URL = "https://example-deployment.convex.site"; delete process.env.AUTH_DEV_BYPASS; delete process.env.SITE_URL; });

const register = (t: T, redirect_uris: string[], client_name = "Claude") => t.fetch("/oauth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name, redirect_uris }) });
const challenge = "a".repeat(43);
const authorize = (t: T, clientId: string, redirectUri: string) => t.fetch(`/oauth/authorize?${new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: redirectUri, code_challenge: challenge, code_challenge_method: "S256", state: "s" })}`);
const rpc = (t: T, headers: Record<string, string>, method = "tools/list", params: Record<string, unknown> = {}) =>
  t.fetch("/mcp", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });

describe("redirect URIs", () => {
  test("those of common assistants are accepted", () => {
    for (const uri of [
      "https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback", // claude.ai, Claude Desktop and mobile
      "https://chatgpt.com/connector_platform_oauth_redirect", // ChatGPT
      "http://localhost:54212/callback", "http://127.0.0.1:33418", "http://[::1]:8080/cb", // Claude Code, VS Code, other native clients
      "https://vscode.dev/redirect", "cursor://anysphere.cursor-retrieval/oauth/user-x/callback", "vscode://vscode.github-authentication/did-authenticate",
    ]) expect(redirectOk(uri), uri).toBe(true);
  });
  test("anything that could run code or reach another site in the clear is refused", () => {
    for (const uri of ["http://evil.example/cb", "javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "https://claude.ai/cb#frag", "not a url", "vbscript:x", "blob:https://a/b"]) expect(redirectOk(uri), uri).toBe(false);
  });
  test("a loopback redirect may come back on another port (RFC 8252), nothing else may differ", () => {
    const reg = ["http://localhost:54212/callback", "https://claude.ai/api/mcp/auth_callback"];
    expect(redirectMatches(reg, "http://localhost:60001/callback")).toBe(true);
    expect(redirectMatches(reg, "http://localhost:60001/other")).toBe(false);
    expect(redirectMatches(reg, "http://127.0.0.1:54212/callback")).toBe(false);
    expect(redirectMatches(reg, "https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectMatches(reg, "https://claude.ai/api/mcp/other")).toBe(false);
  });
});

describe("registration and authorization", () => {
  test("Cursor's private-use scheme registers; a refused one says what is allowed", async () => {
    const t = convexTest(schema, modules);
    expect((await register(t, ["cursor://anysphere.cursor-retrieval/oauth/user-cw/callback"], "Cursor")).status).toBe(201);
    const bad = await register(t, ["http://evil.example/cb"]);
    expect(bad.status).toBe(400);
    expect((await bad.json()).error_description).toMatch(/localhost.*Refused: http:\/\/evil\.example\/cb/);
  });
  test("a loopback client coming back on a new port reaches the Connect page", async () => {
    const t = convexTest(schema, modules);
    const { client_id } = await (await register(t, ["http://localhost:54212/callback"], "Claude Code")).json();
    const r = await authorize(t, client_id, "http://localhost:60123/callback");
    expect(r.status).toBe(302);
    expect(r.headers.get("Location")).toMatch(/\/#\/connect\/cwq_/);
  });
  test("an unknown client or redirect shows the person a page saying to add the connector again", async () => {
    const t = convexTest(schema, modules);
    const unknown = await authorize(t, "cwo_gone", "https://claude.ai/api/mcp/auth_callback");
    expect(unknown.status).toBe(400);
    expect(unknown.headers.get("Content-Type")).toMatch(/html/);
    expect(await unknown.text()).toMatch(/remove the Centaur Werewolf connector and add it again/);
    const { client_id } = await (await register(t, ["https://claude.ai/api/mcp/auth_callback"])).json();
    expect(await (await authorize(t, client_id, "https://elsewhere.example/cb")).text()).toMatch(/did not register/);
  });
  test("an expired or unknown request at /oauth/complete says to start again from the assistant", async () => {
    const t = convexTest(schema, modules);
    const r = await t.fetch("/oauth/complete?request=cwq_nope&completion=x");
    expect(r.status).toBe(410);
    expect(await r.text()).toMatch(/start again from your assistant/);
  });
  test("token errors say which flow to restart", async () => {
    const t = convexTest(schema, modules);
    const tok = (body: Record<string, string>) => t.fetch("/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });
    expect((await (await tok({ grant_type: "authorization_code", code: "x" })).json()).error_description).toMatch(/Missing: code_verifier, client_id, redirect_uri/);
    expect((await (await tok({ grant_type: "refresh_token", refresh_token: "cwr_x", client_id: "c" })).json()).error_description).toMatch(/Sign in again/);
    expect((await (await tok({ grant_type: "authorization_code", code: "cwc_x", code_verifier: "v", client_id: "c", redirect_uri: "https://claude.ai/x" })).json()).error_description).toMatch(/Start the authorization flow again/);
  });
});

describe("the MCP endpoint", () => {
  test("no token: a bare challenge pointing at the metadata, with words on what to do", async () => {
    const t = convexTest(schema, modules);
    const r = await rpc(t, {});
    expect(r.status).toBe(401);
    expect(r.headers.get("WWW-Authenticate")).toBe('Bearer resource_metadata="https://example-deployment.convex.site/.well-known/oauth-protected-resource/mcp"');
    expect((await r.json()).message).toMatch(/custom connector/);
  });
  test("a token that does not work: invalid_token, so the client refreshes or signs in again", async () => {
    const t = convexTest(schema, modules);
    const r = await rpc(t, { Authorization: "Bearer cwa_unknown" });
    expect(r.status).toBe(401);
    expect(r.headers.get("WWW-Authenticate")).toMatch(/^Bearer error="invalid_token", .*resource_metadata="/);
    expect((await r.json()).message).toMatch(/Connect again/);
  });
  test("a browser-based client on an allowed origin gets CORS; another origin gets none", async () => {
    const t = convexTest(schema, modules);
    const pre = await t.fetch("/mcp", { method: "OPTIONS", headers: { Origin: "http://localhost:6274", "Access-Control-Request-Method": "POST" } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("Access-Control-Allow-Origin")).toBe("http://localhost:6274");
    expect(pre.headers.get("Access-Control-Allow-Headers")).toMatch(/Authorization/);
    const r = await rpc(t, { Origin: "http://localhost:6274" });
    expect(r.headers.get("Access-Control-Expose-Headers")).toMatch(/WWW-Authenticate/);
    expect((await t.fetch("/mcp", { method: "OPTIONS", headers: { Origin: "https://evil.example" } })).headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
  test("a client on a newer protocol version is answered", async () => {
    const t = convexTest(schema, modules);
    const { key } = (await t.withIdentity(ada).mutation(api.commands.run, { id: "connect.createKey", args: { scopes: ["rooms:list"], label: "k" } })) as { key: string };
    const r = await rpc(t, { Authorization: `Bearer ${key}`, Origin: "https://claude.ai" }, "initialize", { protocolVersion: "2025-11-25" });
    expect(r.status).toBe(200);
    expect(r.headers.get("Access-Control-Allow-Origin")).toBe("https://claude.ai");
    expect((await r.json()).result.protocolVersion).toBe("2025-11-25");
  });
});
