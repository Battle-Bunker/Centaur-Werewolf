# Sign-in

Nobody creates or joins a table, takes a seat, chats or acts without a signed-in Google account. Sign-in is
[Convex Auth](https://docs.convex.dev/auth/convex-auth) (`@convex-dev/auth`, version 2), Convex's own auth library,
running inside the deployment as two Convex components, with Google as the only method: no passwords, no other
provider. It replaced Better Auth; see "Moving from Better Auth" below.

## Owner steps

The Google OAuth client and the two Convex variables from the first setup stay as they are. **One thing changes: the
redirect URI.** Add the new one to the existing client before this version is deployed, or Google will refuse the
sign-in with `Error 400: redirect_uri_mismatch`.

1. **Add the new redirect URI to the Google client.** <https://console.cloud.google.com/auth/clients> → open the
   client (`Centaur Werewolf (dev)`) → **Authorised redirect URIs** → **Add URI**:
   - `https://dashing-clam-318.ap-southeast-2.convex.site/api/auth/google/callback`
   - and, for signing in with Google against a local backend: `http://127.0.0.1:3211/api/auth/google/callback`
   
   Press **Save**. Google says a change can take a few minutes to apply. Leave the old URIs
   (`…/api/auth/callback/google`) in place until this version is live, then remove them. The authorised JavaScript
   origins need no change.

2. **Convex variables: nothing to add.** The deployment already has `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
   (<https://dashboard.convex.dev/t/cyphid/centaur-werewolf/dashing-clam-318/settings/environment-variables>), and
   Convex Auth needs no others: the deployment signs the session tokens with its own key. They are now *required*:
   Convex refuses a deploy while either is missing, and refuses to delete them.

3. **After this version is live** (optional tidying): delete `BETTER_AUTH_SECRET`, which nothing reads any more:

   ```bash
   export CONVEX_DEPLOY_KEY='dev:dashing-clam-318|…'
   npx convex env remove BETTER_AUTH_SECRET
   ```

4. **Try it.** Open <https://dashing-clam-318.ap-southeast-2.convex.site>, press **Continue with Google**, and you
   should land back on the page you left, signed in, with your presets and your seats from before (see "Moving from
   Better Auth"). Everyone is signed out once by the change and signs in again.

Setting sign-in up from nothing (a new deployment): create the Google client as before
([Branding](https://console.cloud.google.com/auth/branding), [Audience](https://console.cloud.google.com/auth/audience),
[Clients](https://console.cloud.google.com/auth/clients/create): type **Web application**, JavaScript origin
`https://<deployment>.convex.site`, redirect URI `https://<deployment>.convex.site/api/auth/google/callback`), then,
before the first deploy:

```bash
npx convex env set GOOGLE_CLIENT_ID '…….apps.googleusercontent.com'
npx convex env set GOOGLE_CLIENT_SECRET 'GOCSPX-……'
```

## How it works

```
browser ── Continue with Google ──▶ mutation userAuth:startSignInWithGoogle { redirectTo: the page it is on }
        ◀── the Google URL, and a state the browser keeps
        ──▶ accounts.google.com: the person picks an account
Google  ── GET /api/auth/google/callback?code&state ──▶ the Google component exchanges the code, checks the id token,
        ◀── 302 back to the page the person left, with a one-time code ──
browser ──▶ mutation userAuth:completeSignInWithGoogle { code, state }: the user row is made or refreshed, a session
            begins, and the browser gets an access token (one minute) and a refresh token
        ── the Convex client sends the access token and renews it; functions resolve it with getAuthUserId(ctx)
```

- **`convex/convex.config.ts`** mounts the two components: `auth` (the core: sessions and refresh tokens) and
  `authGoogle` (which Google account is which user; Google's callback route), and binds the Google client's id and
  secret to the deployment's `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. **`convex/userAuth.ts`** exports the
  functions the browser calls. **`convex/auth.config.ts`** tells Convex to accept the tokens the core mints, which
  the deployment signs with its own key (public keys at `<CONVEX_CLOUD_URL>/.well-known/jwks.json`): there is no
  signing secret to keep.
- **`convex/users.ts`** owns the `users` table: one row per person, holding their Google display name and picture
  and nothing else. No email address is stored anywhere in the app's tables, and the access token carries nothing
  about the person at all (only a session id). The row's id is the user id that seats and presets are keyed by.
- **`convex/identity.ts`** is the only place the game learns who is calling: `userOf(ctx)` resolves the token to its
  session and the session to the person's row, or null. A session that has ended is nobody at once.
- **The gate is on the server.** `convex/commands.ts` `dispatch`, the one path every command takes, refuses an app
  call with no signed-in person before anything else. The per-viewer queries (`rooms.view`, `rooms.mine`,
  `rooms.connectRequest`, `presets.list`) refuse too. The sign-in screen in the app is only the way in.
- **A seat belongs to a person.** A `players` row carries `user` (the id of their row in `users`), indexed by user and
  room: the same person joining again gets the same seat, from any browser, and nobody else can take it. The account's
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
    (`onSignIn` in `convex/users.ts`), and a seat
    whose name is not its account's is corrected by that person's next action at the table, including the page's own
    heartbeat. That also brings seats named under earlier versions (a chosen name, a first name) to the account's
    name on the person's next visit. It happens in the lobby and after a game only: a name never changes under a game
    in progress. Names already written into past chat messages stay as they were.
  - **Who has no Google name.** Practice bots keep their own names; an assistant acts under its player's name.
    Development users are "Dev 1", "Dev 2", or the name their script gives them with `devName` (below).
- **Coming back to where you were.** Signing in returns the browser to the exact address it left, so an invite link
  (`#/CODE`) opened while signed out leads through Google and lands on that table, and an assistant's request to
  connect (`#/connect/…`) or for a grant (`#/grant/…`) lands on its consent screen. A sign-in may return only to the
  web app's own origin (`appUrl()` in `convex/mcp.ts`: `SITE_URL` if set, else the deployment's own site URL, else
  `http://localhost:5173` against a local backend).
- **Signing out** (the account control at the right of the header) ends the session on the server, and the token that
  worked a moment before is refused at once. An access token lives one minute and the browser renews it; a session
  ends after 30 days at the latest.
- **The same on the deployed site and locally.** The browser talks to Convex Auth through ordinary Convex functions
  over the connection it already has, and keeps its tokens in its own storage, so nothing depends on cookies or on
  the app and the backend sharing an origin. The one HTTP route is Google's callback.

### The two auth systems

| | People | AI assistants |
|---|---|---|
| What | Google sign-in through Convex Auth | The app's own OAuth 2.1 server and pasted keys (`cwk_…`) for MCP |
| Code | `convex/userAuth.ts`, `convex/users.ts`, `convex/auth.config.ts`, `convex/identity.ts`, `src/app/account.tsx` | `convex/mcpAuth.ts`, `convex/mcp.ts`, the `/oauth/*` routes in `convex/http.ts` |
| Routes | `/api/auth/google/callback` | `/mcp`, `/oauth/*`, `/.well-known/oauth-authorization-server`, `/.well-known/oauth-protected-resource` |
| Proves | which person is at the browser | that an assistant is connected to one person's account, and (with a grant code) may act at one table |

Convex Auth's own examples mount the Google component at `/oauth/google`; here it is mounted at `/api/auth/google`
so that everything under `/oauth/` stays the assistants' server. It claims no `/.well-known/` path on the site.

They meet in one place: an assistant's connection belongs to a person's account, and only that signed-in person can
make a key (`connect.createKey`), approve an OAuth request (`connect.approve`) or grant it a table (`grant.approve`),
because all of these go through the dispatcher. The Connect and grant pages are behind sign-in like every other page.
A connection keeps working after its owner signs out (it is revoked in the app: Assistants / Connect assistant →
Disconnect). An assistant's calls carry no Google session and need none. AI players added by a host are not users:
the host who adds them is the signed-in person responsible.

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

What a code is bound to, checked on every call (`convex/grants.ts` `resolveCode`):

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

MCP clients find the assistants' server through `/.well-known/oauth-protected-resource` and
`/.well-known/oauth-authorization-server`, which are unchanged.

## Environment variables

All on the Convex deployment (never `VITE_…`, never in the repository or the workflow).

| Name | Where | Meaning |
|---|---|---|
| `GOOGLE_CLIENT_ID` | every backend, **required** | The Google OAuth client's id. |
| `GOOGLE_CLIENT_SECRET` | every backend, **required** | The Google OAuth client's secret. |
| `SITE_URL` | optional | Where the web app lives, if not on the deployment itself (docs/deploy.md). It is also the only origin a sign-in returns to. |
| `AUTH_DEV_BYPASS` | **local backends only** | `1` allows development users (below). Never set it on a cloud deployment. |
| `CONVEX_SITE_URL`, `CONVEX_CLOUD_URL` | built in | The deployment's own addresses: the base of Google's callback, and the issuer and keys of the session tokens. |

There is no signing secret and no key pair to generate: the deployment signs the tokens itself.

**If the Google variables are missing.** `convex/convex.config.ts` declares both as required, so Convex itself is the
safeguard: a deploy to a deployment that lacks either is refused with an error naming the variable, the version that
was running keeps running, and neither can be deleted while this code is deployed. (They cannot be declared optional:
Convex refuses to bind a component's required variable to an optional one.) The app's "Sign-in is not configured"
screen is still there for a server that reports it, but with this configuration a deployed server never does.

Redirect URI: `<CONVEX_SITE_URL>/api/auth/google/callback`, so
`https://dashing-clam-318.ap-southeast-2.convex.site/api/auth/google/callback` for the dev deployment and
`http://127.0.0.1:3211/api/auth/google/callback` for a local backend.

## Moving from Better Auth

Sign-in used to be Better Auth through its Convex component. Convex Auth 2 made that unnecessary (it is Convex's own
library, stable since 2.0.0, with Google built in, sessions that end at once, and no secrets beyond Google's), so
Better Auth, its component, its routes and its packages are gone. What that changes for people:

- **Everyone is signed out once** and signs in again with Google.
- **User ids change.** A person is now a row in `users`; before, they were a row inside the Better Auth component.
- **What carries over, by itself, at a person's first sign-in:** their saved presets; their seats (tables they sit at
  are still theirs, the host's seat included); and their assistants' account connections and room grants, which keep
  working. Their name and picture come fresh from Google.
- **How a person is matched:** by their Google account's own id (the `sub` Google gives an account, which Better Auth
  recorded as the account id and Convex Auth receives in the verified id token). Never by email address or by name.
  An old id is taken over once; the user row notes it (`users.movedFrom`).
- **What does not carry over:** the old sessions (hence the one sign-in), and nothing else that matters: the app kept
  no other data per user. Someone who never signs in again simply keeps their old rows untouched.

The old data is not deleted. `convex/legacyBetterAuth/` is a small read-only stand-in mounted under the old
component's name, `betterAuth`, so the old tables stay attached to the deployment and the one lookup above can read
them. It is not Better Auth and runs none of its code. When everyone who matters has signed in again, remove that
folder and its `app.use` line: Convex then unmounts the data, and it can be deleted from the dashboard (Data → the
unmounted `betterAuth` component). Until then the old tables still hold what Better Auth stored, email addresses
included; nothing in the app reads those.

## Development without Google

Play-tests, `sim/`, the end-to-end scripts and the local anonymous backend cannot sign in with Google. A backend can
instead accept **development users**: the `token` argument of `commands:run` and of the room queries (the argument the
app used before accounts) becomes the caller's identity, user id `dev:<token>`.

It is decided on the server, in `convex/identity.ts`, and needs both:

- `AUTH_DEV_BYPASS` set to exactly `1` on the backend, and
- the backend's own site URL being a loopback address, which is only true of a local `convex dev` backend.

A browser cannot turn it on, and on a cloud deployment it stays off even if the variable were set by mistake. Where it
is off, `token` is ignored and only a Google session counts.

A local backend needs the two Google variables too, because the deployment's configuration declares them as required:
`convex dev` reports that they are missing and keeps retrying until they are set. Placeholders are enough to run
everything except a real Google sign-in.

```bash
CONVEX_AGENT_MODE=anonymous npx convex dev          # the local backend, in one terminal
npx convex env set GOOGLE_CLIENT_ID placeholder-client-id.apps.googleusercontent.com   # once per local backend
npx convex env set GOOGLE_CLIENT_SECRET placeholder                                    # once per local backend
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
  OAuth, by a signed-in person only, and granted one table on the grant page. It needs the bypass and the placeholder
  Google variables above on the local backend, and Vite:

  ```bash
  npm run dev:frontend &     # Vite on localhost:5173
  node e2e/auth.cjs
  ```

  It cannot complete a real Google sign-in. `tests/sign-in.test.ts` (in `npm test`) covers the server's gate and the
  seat-to-person binding without a browser.
- **The video check** (`npm run e2e:video`, `e2e/lib.cjs`) seats its browsers the same way, by `cw.token`, so it needs
  the bypass on the local backend too. The call's token (`media.join`) is a command like any other: no signed-in
  person, no token.
- To sign in with Google locally, put the real client id and secret on the local backend instead of the placeholders;
  the redirect URI `http://127.0.0.1:3211/api/auth/google/callback` is in the owner steps.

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
