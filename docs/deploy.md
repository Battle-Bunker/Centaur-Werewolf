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

Nothing else: no GitHub Pages, no GitHub variables. The first push to `develop`
that contains `.github/workflows/deploy-develop.yml` runs the deploy; **Actions** → **Deploy develop** →
**Run workflow** runs it by hand.

## How it works

`.github/workflows/deploy-develop.yml`, on a push to `develop` or a manual run:

1. `npm ci`, `npm run typecheck`, `npm test`. A failure stops the deploy.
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
