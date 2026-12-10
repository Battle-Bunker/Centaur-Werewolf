# Deployment

Every push to `develop` goes live on the project's Convex **development** deployment. Production is not used.

| | |
|---|---|
| Play | https://dashing-clam-318.ap-southeast-2.convex.site |
| MCP server | https://dashing-clam-318.ap-southeast-2.convex.site/mcp |
| Dashboard | https://dashboard.convex.dev/t/cyphid/centaur-werewolf/dashing-clam-318 |
| Deployment | `dashing-clam-318` (dev), project `centaur-werewolf`, team `cyphid` |

## Owner steps

The deployment exists and the game is live on it. Two things are the owner's to do: the deploy key below, so pushes
deploy by themselves, and the Google sign-in settings in [auth.md](auth.md) ("Owner steps"), without which the site
shows "Sign-in is not configured" and nobody can play.

1. Add the dev deploy key to GitHub as a repository secret named exactly `CONVEX_DEPLOY_KEY`:
   GitHub → `Battle-Bunker/Centaur-Werewolf` → **Settings** → **Secrets and variables** → **Actions** →
   **New repository secret** → Name `CONVEX_DEPLOY_KEY`, Secret: the key (it starts with `dev:dashing-clam-318|`).
   Or, from a terminal: `gh secret set CONVEX_DEPLOY_KEY --repo Battle-Bunker/Centaur-Werewolf` and paste the key.

   If you need a fresh key: [deployment settings](https://dashboard.convex.dev/t/cyphid/centaur-werewolf/dashing-clam-318/settings)
   → **Deploy keys** → **Generate a deploy key**. If it asks for permissions, enable `deployment:deploy` and the three
   `deployment:functions:runInternal…` actions (queries, mutations, actions): the upload of the web app runs
   internal functions. Or run `npx convex deployment token create github-actions --deployment dev` after
   `npx convex login`.

2. Set up Google sign-in: [auth.md](auth.md), "Owner steps" (a Google OAuth client, and three Convex environment
   variables: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BETTER_AUTH_SECRET`).
3. For video (optional): the three `LIVEKIT_*` variables on the Convex deployment, see "Environment variables" below.
   Without them the game runs as before, with avatars.

Nothing else: no GitHub Pages, no GitHub variables, and nothing about LiveKit or Google in GitHub. The first push to `develop`
that contains `.github/workflows/deploy-develop.yml` runs the deploy; **Actions** → **Deploy develop** →
**Run workflow** runs it by hand.

## How it works

`.github/workflows/deploy-develop.yml`, on a push to `develop` or a manual run:

1. `npm ci`, `npm run typecheck`, `npm test`. A failure stops the deploy.
   Before them it writes the commit's SHA into `shared/buildId.ts` (in the repository it says `"dev"`), so the
   backend and the web app built in this run carry the same build id.
2. Refuses to continue unless `CONVEX_DEPLOY_KEY` is a development key (`dev:…`).
3. `npx convex deploy --yes` pushes `convex/` (functions, schema, HTTP routes) to the deployment the key belongs
   to. `convex deploy` goes to production only when it has a production key or a logged-in user; with a dev key it
   goes to that dev deployment. The push fails, changing nothing, if existing data does not fit the new schema.
4. `npx @convex-dev/static-hosting upload --build` asks the deployment for its URL, runs `npm run build` with
   `VITE_CONVEX_URL` set to it, uploads `dist/` to Convex file storage and switches to the new files in one step.

The web app is served by Convex itself, through Convex's
[static-hosting component](https://www.convex.dev/components/static-hosting) (`convex/convex.config.ts`). Its
catch-all `GET /*` is registered last in `convex/http.ts`, so `/mcp`, `/oauth/*`, `/api/auth/*` and `/.well-known/*`
keep their paths and the app, the MCP server, the assistants' OAuth server and Google sign-in share one origin: `https://<deployment>.convex.site`. The app
sits at the root of that origin, so its absolute paths (`/art/…`) need no base path, and rooms are `#/CODE` links,
which need no server routing. The alternatives were GitHub Pages (needs a paid plan for a private repository, and a
`/Centaur-Werewolf/` base path), Cloudflare Pages, Netlify or Vercel: each a second account and a second secret.

### Tabs that were open during a deploy

A tab that loaded before a deploy runs the old bundle against the new backend. Every tab subscribes to the backend's
build id (`convex/build.ts`) and, when it differs from its own, reloads itself (`src/app/build.tsx`; the rule is
`shared/staleClient.ts`). The backend goes live a minute or so before the web app does, so the tab first looks at the
page being served and reloads only once it names a new script. As a backstop it reloads at most 3 times, 8 seconds
apart, then shows "The game was updated. Reload to continue." with a Reload button. A tab in a round in progress (night,
day or vote) never reloads by itself: it shows a quiet, dismissible "A new version is ready" bar and reloads once the
round reaches the result screen or the lobby (a deploy on 9 Dec 2026 reloaded every tab mid-game). The exception is an
old bundle that has actually broken (a crash, the room view failing, a command failing with an error that is not the
game's own): it reloads then, within the same 3-reload guard. A crash while rendering shows a
message with a Reload button, never a blank page. `index.html` is served `max-age=0, must-revalidate` with an ETag
and the hashed scripts as immutable, so a reload always gets the current bundle. The id `"dev"` (local development,
the scripted checks) never triggers any of this.

## Environment variables

Frontend build: `VITE_CONVEX_URL` only (the deployment's `.convex.cloud` URL), set by the upload command. The app
gets the MCP URL and the OAuth return URL from the server, so it needs no site URL of its own.

Backend (Convex dashboard → deployment → Settings → Environment variables, or `npx convex env set NAME value`):

| Name | Needed | Meaning |
|---|---|---|
| `CONVEX_SITE_URL`, `CONVEX_CLOUD_URL` | built in | The deployment's own URLs. Used for the MCP URL and every OAuth endpoint. Cannot be set. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `BETTER_AUTH_SECRET` | **yes** | Google sign-in ([auth.md](auth.md)). Without all three the app shows "Sign-in is not configured" and refuses every command; deploys still succeed. |
| `SITE_URL` | no | Where the web app lives: an assistant's OAuth request sends the browser to `SITE_URL/#/connect/…`, that origin may call `/mcp`, and it is the only origin Google sign-in returns to. Unset, it is `CONVEX_SITE_URL` on a cloud deployment and `http://localhost:5173` against a local backend. Set it only if the app moves to another host or a custom domain. |
| `AUTH_DEV_BYPASS` | **never here** | Development users for local backends ([auth.md](auth.md)). It has no effect on a cloud deployment; do not set it anyway. |
| `MCP_ALLOWED_ORIGINS` | no | Extra browser origins allowed to call `/mcp`, comma-separated. |
| `LIVEKIT_URL` | for video | The LiveKit project's URL, `wss://<project>.livekit.cloud` (LiveKit Cloud → Settings → Project). Sent to browsers. |
| `LIVEKIT_API_KEY` | for video | A LiveKit API key (LiveKit Cloud → Settings → Keys). Server only. |
| `LIVEKIT_API_SECRET` | for video | That key's secret. Server only: it signs every access token and every call to LiveKit. Never in a `VITE_` variable, the repository or GitHub. |

### Video (LiveKit)

All three variables, or none. With any missing, the video controls are not shown and nothing calls LiveKit.

```bash
export CONVEX_DEPLOY_KEY='dev:…'            # the dev deployment's key
npx convex env set LIVEKIT_URL 'wss://<project>.livekit.cloud'
npx convex env set LIVEKIT_API_KEY '<key>'
npx convex env set LIVEKIT_API_SECRET '<secret>'
npx convex env list                           # names only when run by an agent
```

Or in the dashboard: deployment → Settings → Environment variables. They take effect at once, without a deploy; the
code that reads them arrives with the next push to `develop`. To switch video off, remove any one of them.

Nothing to configure in the LiveKit project itself: rooms are created when the first player joins the call and close
when empty. A key can be rotated by setting the two key variables again; players already in a call stay in it, and new
joins use the new key. Recording is planned, not built ([design/video.md](design/video.md)); it will need a storage
bucket and its credentials here.

Locally: `CONVEX_AGENT_MODE=anonymous npx convex dev`, then the same three `npx convex env set` commands against the
local backend. `npm run e2e:video` checks the whole path against the real LiveKit project.

## By hand

With the dev key in the environment (never commit it):

```bash
export CONVEX_DEPLOY_KEY='dev:…'
npx convex deploy --yes
npx @convex-dev/static-hosting upload --build
```

Without `CONVEX_DEPLOY_KEY`, `npx convex deploy` targets **production**. Do not run it that way.

## Things to know

- A cloud dev deployment is also what `npx convex dev` pushes to for whoever owns it. If the owner runs
  `npx convex dev` against `dashing-clam-318`, their working tree replaces the deployed functions until the next
  push to `develop`. Local work is safest on the local backend (`CONVEX_AGENT_MODE=anonymous npx convex dev`).
- Between steps 3 and 4 (a few seconds) the new backend serves the previous web app.
- Local development: `npm run dev`, Vite on port 5173, and `npx convex env set AUTH_DEV_BYPASS 1` on the local
  backend to sign in as a development user ([auth.md](auth.md)).
- A deploy changes the schema without a migration: `players.user` is optional. Rooms made before accounts stay in the
  database with seats nobody can take again ([auth.md](auth.md), "Rooms from before accounts").
- To move to production later: generate a production deploy key, add a second workflow for `main` that runs
  `npx convex deploy` and `npx @convex-dev/static-hosting upload --build --prod`.
