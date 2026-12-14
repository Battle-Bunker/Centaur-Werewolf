# Sign-in

Nobody creates or joins a table, takes a seat, chats or acts without a signed-in Google account. Sign-in is
[Better Auth](https://www.better-auth.com) running inside the Convex deployment through Convex's
[Better Auth component](https://labs.convex.dev/better-auth) (`@convex-dev/better-auth`), with Google as the only
method: no passwords, no other provider.

Until the owner steps below are done, the site shows "Sign-in is not configured on this server" and nobody can play.

## Owner steps

Do these once. Steps 1 to 4 are in the Google Cloud console; steps 5 and 6 put three values into Convex. Nothing goes
into the repository, GitHub secrets or the workflow. The order of merging and of these steps does not matter: the
variables take effect as soon as they are set, without a deploy.

1. **Pick or create a Google Cloud project.** <https://console.cloud.google.com/projectcreate> (any name, for example
   `Centaur Werewolf`). Make sure it is the project selected in the console's top bar for the next steps.

2. **Branding (the consent screen).** <https://console.cloud.google.com/auth/branding>. If it says the Google Auth
   Platform is not configured, press **Get started** and fill in:
   - App name: `Centaur Werewolf`
   - User support email: your address
   - Audience: **External**
   - Contact information: your address
   
   Agree and create. Nothing else is needed on this page. If it later asks for an *authorised domain* for the redirect
   URI in step 4, add the one it proposes (`convex.site`, or the full host
   `dashing-clam-318.ap-southeast-2.convex.site`).

3. **Audience (who may sign in).** <https://console.cloud.google.com/auth/audience>. A new app is in **Testing**:
   only the Google accounts listed under **Test users** can sign in (up to 100). Either
   - press **Add users** and add every player's Google address, your own included; or
   - press **Publish app** so that any Google account can sign in. The app asks only for the basic scopes (`openid`,
     `email`, `profile`), which need no Google verification.

4. **Create the OAuth client.** <https://console.cloud.google.com/auth/clients/create> (or
   <https://console.cloud.google.com/auth/clients> → **Create client**).
   - Application type: **Web application**
   - Name: `Centaur Werewolf (dev)`
   - Authorised JavaScript origins, **Add URI** twice:
     - `https://dashing-clam-318.ap-southeast-2.convex.site`
     - `http://localhost:5173`
   - Authorised redirect URIs, **Add URI** twice:
     - `https://dashing-clam-318.ap-southeast-2.convex.site/api/auth/callback/google`
     - `http://127.0.0.1:3211/api/auth/callback/google`
   
   Press **Create**. Copy the **Client ID** (it ends in `.apps.googleusercontent.com`) and the **Client secret** (it
   starts with `GOCSPX-`). The secret is shown only now: copy it before closing the dialog, or download the JSON.

   The first origin and redirect URI are the live dev site. The `localhost` / `127.0.0.1` ones are for local
   development against a local backend, and can be left out if nobody signs in with Google locally.

5. **Put the three values into the dev deployment's environment variables.**
   <https://dashboard.convex.dev/t/cyphid/centaur-werewolf/dashing-clam-318/settings/environment-variables> →
   **Add**, three times, with exactly these names:

   | Name | Value |
   |---|---|
   | `GOOGLE_CLIENT_ID` | the Client ID from step 4 |
   | `GOOGLE_CLIENT_SECRET` | the Client secret from step 4 |
   | `BETTER_AUTH_SECRET` | a long random string of your own: the output of `openssl rand -base64 32` |

   Press **Save**. Or, from a terminal in this repository, with the dev deploy key (docs/deploy.md):

   ```bash
   export CONVEX_DEPLOY_KEY='dev:dashing-clam-318|…'
   npx convex env set GOOGLE_CLIENT_ID '…….apps.googleusercontent.com'
   npx convex env set GOOGLE_CLIENT_SECRET 'GOCSPX-……'
   npx convex env set BETTER_AUTH_SECRET "$(openssl rand -base64 32)"
   ```

   Do **not** add `AUTH_DEV_BYPASS` to this deployment (see "Development without Google"). `SITE_URL` is not needed:
   the app is served by the deployment itself.

6. **Try it.** Open <https://dashing-clam-318.ap-southeast-2.convex.site>, press **Continue with Google**, pick an
   account, and you should land back on the page you left, signed in. If Google shows
   `Error 400: redirect_uri_mismatch`, the redirect URI in step 4 is not exactly the one above; `Error 403:
   access_denied` means the account is not a test user (step 3).

`BETTER_AUTH_SECRET` signs sessions. Changing it later signs everyone out. To rotate the Google secret, add a new one
on the client's page in the console, set `GOOGLE_CLIENT_SECRET` again, then delete the old one.

## How it works

```
browser ── Continue with Google ──▶ POST /api/auth/sign-in/social          (Better Auth, on the deployment)
        ◀── accounts.google.com ───  the person picks an account
Google  ── GET /api/auth/callback/google?code&state ──▶ Better Auth creates the user and a session,
        ◀── 302 back to the page the person left, with a one-time token ──
browser ── exchanges the one-time token for the session, then asks /api/auth/convex/token for a short JWT
        ── the Convex client sends that JWT; functions read it with ctx.auth.getUserIdentity()
```

- **`convex/userAuth.ts`** is the Better Auth instance: Google only, stored in the `betterAuth` component
  (`convex/convex.config.ts`), whose tables are separate from the game's schema. **`convex/auth.config.ts`** tells
  Convex to accept the JWTs it mints. Its routes are everything under `/api/auth/` and
  `/.well-known/openid-configuration`, registered in `convex/http.ts` before the web app's catch-all.
- **`convex/identity.ts`** is the only place the game learns who is calling: `userOf(ctx)` gives the signed-in
  person's user id, name and picture, or null. The JWT carries no email address (the payload is defined in
  `convex/userAuth.ts`), so no game function ever holds one.
- **The gate is on the server.** `convex/commands.ts` `dispatch`, the one path every command takes, refuses an app
  call with no signed-in person before anything else. The per-viewer queries in `convex/rooms.ts` (`view`, `mine`,
  `connectRequest`) refuse too. The sign-in screen in the app is only the way in.
- **A seat belongs to a person.** A `players` row carries `user` (the Better Auth user id), indexed by user and room:
  the same person joining again gets the same seat, from any browser, and nobody else can take it. The account's
  picture, if any, is copied to the row when they sit down and shown on their seat. Other players are sent a name and
  a picture: never an email address or a user id.
- **A player's name is their Google display name.** Nobody is asked for a name and nobody can set one: there is no
  rename command, and `room.create` and `room.join` take no name (in the app, the palette and over MCP alike).
  Opening a table, joining by code and opening an invite link seat a signed-in person at once, under the account's
  whole display name as Google gives it (`accountName` in `convex/identity.ts`): nothing is shortened, and nothing is
  ever derived from the email address. An account with no name is "Player".
  - **Identical names.** Only when someone at the table already shows the identical name is a number added to the later
    one ("Sam Kim 2"), so votes, chat and logs stay unambiguous. It is decided when they sit down and kept on the seat,
    so it does not shift when others come and go. There is no other disambiguation.
  - **Long names** wrap where there is room (chat, the lobby list, the result) and are cut with "…" where there is not
    (seat tiles), with the whole name on hover or long-press. `node e2e/names.cjs` checks every phase at a desktop's
    and a phone's width.
  - **When a name changes.** The account's name and picture are taken from Google again at every sign-in
    (`overrideUserInfoOnSignIn`), reach the game with the next token (within 15 minutes of signing in), and a seat
    whose name is not its account's is corrected by that person's next action at the table, including the page's own
    heartbeat. That also brings seats named under earlier versions (a chosen name, a first name) to the account's
    name on the person's next visit. It happens in the lobby and after a game only: a name never changes under a game
    in progress. Names already written into past chat messages stay as they were.
  - **Who has no Google name.** Practice bots keep their own names; an assistant acts under its player's name.
    Development users are "Dev 1", "Dev 2", or the name their script gives them with `devName` (below).
- **Coming back to where you were.** Signing in returns the browser to the exact address it left, so an invite link
  (`#/CODE`) opened while signed out leads through Google and lands on that table's invite, and an assistant's request
  to connect (`#/connect/…`) or for a grant (`#/grant/…`) lands on its consent screen.
- **Signing out** (the account control at the right of the header) ends the session. A JWT already issued stays valid
  until it expires, at most 15 minutes later; the app drops it at once.
- **One code path for both layouts.** The app talks to `/api/auth` with Better Auth's cross-domain plugin (the session
  is kept in the browser's storage and sent in a header, not in a cookie). That works when the app and the backend
  share an origin (the deployed site) and when they do not (Vite on `localhost:5173`, backend on `127.0.0.1:3211`).
  Only the web app's own origin is trusted: `SITE_URL` if set, else the deployment's own site URL, else
  `http://localhost:5173` against a local backend (`appUrl()` in `convex/mcp.ts`).

### The two auth systems

| | People | AI assistants |
|---|---|---|
| What | Google sign-in through Better Auth | The app's own OAuth 2.1 server and pasted keys (`cwk_…`) for MCP |
| Code | `convex/userAuth.ts`, `convex/auth.config.ts`, `convex/identity.ts`, `src/app/account.tsx`, `src/app/userAuthClient.ts` | `convex/mcpAuth.ts`, `convex/mcp.ts`, the `/oauth/*` routes in `convex/http.ts` |
| Routes | `/api/auth/*`, `/.well-known/openid-configuration` | `/mcp`, `/oauth/*`, `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource` |
| Proves | which person is at the browser | that an assistant is connected to one person's account, and (with a grant code) may act at one table |

They meet in one place: an assistant's connection belongs to a person's account, and only that signed-in person can
make a key (`connect.createKey`), approve an OAuth request (`connect.approve`) or grant it a table (`grant.approve`),
because all of these go through the dispatcher. The Connect and grant pages are behind sign-in like every other page.
A connection keeps working after its owner signs out (it is revoked in the app: Assistants / Connect assistant →
Disconnect). An assistant's calls carry no Google session and need none.

## Assistants: account connections and room grants

**Connecting** an assistant (the claude.ai connector URL with OAuth, or a pasted key) connects it to the person's
ACCOUNT, never to a seat. The person picks its **account permissions** on the Connect page (or when making a key), one
per kind of account operation (`AccountScope` in `shared/commands.ts`):

| Permission | MCP tools |
|---|---|
| `grants:request` | `grant_request`, `grant_await`, `grant_release`, and every room tool (each still needs a grant) |
| `rooms:list` | `rooms_list` |
| `rooms:create` | `room_create` |
| `rooms:join` | `room_join` |
| `presets:read` | `preset_list`, `preset_export` |
| `presets:write` | `preset_import`, `preset_rename`, `preset_duplicate`, `preset_delete`; `preset_save` with a grant |

`account_view` and `rules_read` (the general rules) need none. An OAuth client asks with the `scope` parameter
(space-separated names above; none named means all); the person may give fewer, never more.

**Acting in a room** takes a **grant**. Every room tool (`room_view`, `night_planStep`, `chat_send`, `game_start`, …)
takes a `grant` argument, a code for one room:

1. The assistant calls `grant_request { room, permissions, reason? }`. It gets a link to this site,
   `<app>/#/grant/<request>`, and gives it to the person.
2. The person opens it, signed in. Only the account the connection belongs to can answer, and only from a seat at that
   table (the page offers to join). They choose the **room permissions**: `view` (always), `play` (night rules, votes,
   day powers, sit out, leave), `chat` (talk as them, signed and sealed messages included), `host` (setup, presets,
   start and end games; only if they host the table); never more than the assistant asked for. And how long: 1 hour,
   8 hours, 1 day or 7 days.
3. The assistant calls `grant_await { request }` and receives the code, once.

Or the person grants the table without a request: at the table, Connect assistant → **Let it play here** next to a
connected assistant (`grant.give`: see, play, talk, and run the table if they host; 8 hours). Such a grant has no code.

**The room's code works as the grant.** Once a connection holds a live grant for a room, passing the room's four-letter
code as `grant` names that grant (`resolveRoom`). A grant only ever works for the connection it was issued to, so this
reveals and widens nothing, and it is what keeps an assistant playing after it lost the code (a new chat, a restart) or
when it was granted the table from the app. `grant_request` for a room the connection already holds a grant for that
covers what it asks answers `alreadyGranted` at once, with nothing for the person to approve. `account_view` lists the
tables the connection holds grants for.

What a grant is bound to, checked on every call (`convex/grants.ts` `resolveCode`, `resolveRoom`):

- **The connection that asked.** A code presented by any other connection, even one of the same person's, does not
  work. A leaked code alone is useless.
- **One room and one seat.** The code decides where the call acts; nothing in the call can name another room.
- **The room permissions granted.** Each room tool needs one (`roomPermissionOf`: host commands `host`, reads `view`,
  talk `chat`, the rest `play`); the host's commands still check the seat is host at the time of the call.
- **Its expiry, and revocation.** The person revokes a grant from the table (Connect assistant → Revoke), or the whole
  connection with all its grants (Disconnect); the assistant can give one up (`grant_release`); leaving the table
  kills every grant to that seat.

Only hashes are stored (request ids, codes, keys, tokens). A connection may have at most 5 unanswered requests; a
request lasts 10 minutes. While a seat a connection holds a grant for is cut off (the Hush), the whole connection
answers like an unreachable server, so an account call cannot tell a cut from an outage.

Connections from before this change were bound to one seat; they no longer authenticate (401), so an MCP client signs
in again (the connector reconnects) and gets an account connection.

Tests: `tests/grants.test.ts` (the MCP endpoint through convex-test), `sim/smoke.ts`, `e2e/auth.cjs` (the Connect and
grant pages in a browser). The harness (`sim/lib.ts` `connectSeat`) connects each seat by the same flow and passes the
grant code to every room tool; `sim/mcp-shim.ts` holds arena agents' grants for them, so their tools look as before.

**For players**: docs/connect-an-assistant.md (the same steps as the Connect dialog: the URL per assistant, the
approval page, the grant).

**What clients may register and how they are answered** (`convex/http.ts`, `convex/mcp.ts`):

- Redirect URIs: https (claude.ai and Claude Desktop `https://claude.ai/api/mcp/auth_callback`, ChatGPT
  `https://chatgpt.com/connector_platform_oauth_redirect`, `https://vscode.dev/redirect`), http on `localhost`,
  `127.0.0.1` or `[::1]` (Claude Code, MCP Inspector, VS Code), or a desktop app's own scheme (`cursor://…`,
  `vscode://…`); never `javascript:`, `data:`, `file:` and the like, nor a fragment. A loopback redirect may come back
  on another port than it registered (RFC 8252 7.3); nothing else may differ.
- `/mcp` without a token: 401 with `WWW-Authenticate: Bearer resource_metadata="…"` and a message saying how to
  connect. With a token that does not work (unknown, expired, revoked, or a seat-bound connection from before 9 Dec):
  401 with `error="invalid_token"`, so a client refreshes or signs in again, and a message saying how to reconnect.
- A browser-based client on an allowed origin (the app, claude.ai, claude.com, chatgpt.com, localhost,
  `MCP_ALLOWED_ORIGINS`) gets CORS on `/mcp`, its preflight included.
- `/oauth/authorize` with an unknown client or a redirect it did not register, and `/oauth/complete` with an expired
  request, show the person an HTML page saying what to do (remove and add the connector again, or start again from the
  assistant), never JSON. Token errors name what is missing or which flow to restart.
- `node e2e/mcp-connect.cjs` runs all of it as a client would, from a fresh account: discovery, registration of the
  common clients' redirect URIs, consent in a browser, token and refresh, `room_create`, the grant page, and a whole
  game hosted and played over MCP. `tests/mcp-connect.test.ts` covers the same answers without a browser.

MCP clients find the assistants' server through `/.well-known/oauth-protected-resource` and
`/.well-known/oauth-authorization-server`, which are unchanged. Better Auth adds `/.well-known/openid-configuration`
(metadata for the Convex JWTs, not a sign-in service for clients); a client that follows the MCP discovery order never
reads it.

## Environment variables

All on the Convex deployment (never `VITE_…`, never in the repository or the workflow).

| Name | Where | Meaning |
|---|---|---|
| `GOOGLE_CLIENT_ID` | cloud, and locally to sign in with Google | The OAuth client's id. |
| `GOOGLE_CLIENT_SECRET` | same | The OAuth client's secret. |
| `BETTER_AUTH_SECRET` | same | Signs sessions. Any long random string; a different one per deployment. |
| `SITE_URL` | optional | Where the web app lives, if not on the deployment itself (docs/deploy.md). It is also the only origin sign-in trusts. |
| `AUTH_DEV_BYPASS` | **local backends only** | `1` allows development users (below). Never set it on a cloud deployment. |
| `CONVEX_SITE_URL` | built in | The deployment's own origin: the base of every auth route and the JWT issuer. |

Google sign-in counts as configured when the first three are all set. Until then the app shows the "not configured"
screen and every command is refused, but nothing crashes and deploys succeed.

Redirect URI: `<CONVEX_SITE_URL>/api/auth/callback/google`, so
`https://dashing-clam-318.ap-southeast-2.convex.site/api/auth/callback/google` for the dev deployment and
`http://127.0.0.1:3211/api/auth/callback/google` for a local backend.

## Development without Google

Play-tests, `sim/`, the end-to-end scripts and the local anonymous backend cannot sign in with Google. A backend can
instead accept **development users**: the `token` argument of `commands:run` and of the room queries (the argument the
app used before accounts) becomes the caller's identity, user id `dev:<token>`.

It is decided on the server, in `convex/identity.ts`, and needs both:

- `AUTH_DEV_BYPASS` set to exactly `1` on the backend, and
- the backend's own site URL being a loopback address, which is only true of a local `convex dev` backend.

A browser cannot turn it on, and on a cloud deployment it stays off even if the variable were set by mistake. Where it
is off, `token` is ignored and only a Google session counts.

```bash
CONVEX_AGENT_MODE=anonymous npx convex dev          # the local backend, in one terminal
npx convex env set AUTH_DEV_BYPASS 1                # once per local backend
npx tsx sim/smoke.ts                                # the harness signs its seats in as development users
```

- **The harness** (`sim/lib.ts` `run`, `view`, `setupTable`; so `sim/smoke.ts`, `sim/arena.ts`, the baselines and
  the deal checks) gives every seat a random token, which is that seat's development user. Such a user has no account to take a name
  from, so `commands:run` accepts `devName` next to `token`: the harness's `run` sends the `name` it is given for
  `room.create` and `room.join` that way. Like `token`, `devName` is ignored where the bypass is off. It then connects
  each seat an assistant and grants it the table (`connectSeat`), and the players act over MCP with those keys.
- **In the browser**, the sign-in screen of such a backend has a second button, **Continue as a development user**. It
  makes a random id in `localStorage` (`cw.token`); signing out removes it. Such a user is seated as "Dev 1", "Dev 2", … A script may set `cw.token` itself before
  the page loads to be a chosen user.
- **`node e2e/auth.cjs`** checks sign-in end to end in a browser: a signed-out visitor is stopped on every page and by
  the server; "Continue with Google" leaves for `accounts.google.com` with the right client id, redirect URI and
  state; two development users open, join and play a table; an assistant is connected to an account by key and by
  OAuth, by a signed-in person only, and granted one table on the grant page. It needs the bypass and placeholder Google variables on the local backend:

  ```bash
  npx convex env set GOOGLE_CLIENT_ID placeholder-client-id.apps.googleusercontent.com
  npx convex env set GOOGLE_CLIENT_SECRET placeholder
  npx convex env set BETTER_AUTH_SECRET "$(openssl rand -base64 32)"
  npm run dev:frontend &     # Vite on localhost:5173
  node e2e/auth.cjs
  ```

  It cannot complete a real Google sign-in. `tests/sign-in.test.ts` (in `npm test`) covers the server's gate and the
  seat-to-person binding without a browser.
- **The video check** (`npm run e2e:video`, `e2e/lib.cjs`) seats its browsers the same way, by `cw.token`, so it needs
  the bypass on the local backend too. The call's token (`media.join`) is a command like any other: no signed-in
  person, no token.
- To sign in with Google locally, put the real client id and secret on the local backend instead of the placeholders;
  the redirect URI `http://127.0.0.1:3211/api/auth/callback/google` is in the owner steps.

## Rooms from before accounts

Players used to be identified by a random token in the browser. Those rows stay valid (`players.token` is still in the
schema, and `players.user` is optional), so the deploy needs no migration, but nobody can be those players again:
their rooms are still there and can be opened by their link, yet every seat in them is orphaned, the host's included,
and their assistant keys no longer work. Start new tables. To clear the old ones away, run this until it answers
`removed: 0` (it deletes rooms in which no person is bound to a user, with their players, chat and connections):

```bash
npx convex run identity:removeLegacyRooms
```

Saved presets are not lost. They were keyed by the same browser token; the first time a browser that still holds it
signs in, the app hands the token to `presets.claimLegacy`, which moves those presets to the signed-in person, and
then forgets the token (docs/architecture.md, "Presets").
