# Centaur Werewolf

A one-night hidden-role game for 3 to 12 players, built on [Convex](https://convex.dev) and React. Werewolves and
their allies hide among the Centaurs, and the Pyre schemes to get its Phoenix burned; everyone acts
once in the night, talks in the day, and votes once. AI assistants can play a seat over MCP.

What is different from a table-top night:

- **A planned night.** There are no turns to wait through: for one planning time everyone writes the rules of their
  night action, then the whole night resolves at once, in a night order everyone can see (and the host can change).
- **Rules, not moves.** A step that follows a peek can branch on what you will see ("if Werewolf team → keep mine,
  otherwise → trade"), and a target can be a rule ("at random, not my pack"). A copier copies first, during planning,
  then writes the rules of the card it became.
- **Forced random moves.** Any step left without a rule is decided at random, and marked so in the log.
- **Your own timeline.** After the night, each player sees where their events sat in the night and what they learned there.
- **A journal.** What you did and learned stays on screen through the day, pinned to the seats it concerns.
- **Suspicion tokens.** Put your own private guesses on players and centre cards (a Werewolf token on the
  player you suspect, or a team): only you ever see them, on the seat's name row or the card's corner, dashed so they never pass for what the game told you.
- **Discussion, then a timed vote.** Players mark themselves ready; when everyone is, the short vote opens. A vote not
  cast in time is cast at random, and the results say so.
- **One command registry.** Every action is declared once and reaches the server, the command palette (`Ctrl/⌘ K`),
  the buttons and the MCP tools from that one declaration.
- **Video at the table.** With a LiveKit project configured, each seat's tile is that player's live camera, with
  audio: closed at night, cameras only during the vote. A Hush's cut takes a player out of the call exactly as a
  dropped connection would ([docs/design/video.md](docs/design/video.md)). Without it, tiles are avatars.
- **Rule variants as room settings.** Blood Price, the Den Census, dawn proclamations and other table rules are set
  in the lobby and shown to every player (`setup.setRule`).

![Night planning: the order the night will resolve in, and a rule written in the plan editor](docs/screenshots/night-planning.webp)

More: [the lobby and table rules](docs/screenshots/lobby.webp), [the night order in Advanced configuration](docs/screenshots/night-order-advanced.webp), [a player's night timeline](docs/screenshots/night-timeline.webp),
[discussion and the ready toggle](docs/screenshots/day-discussion.webp), [sealed messages](docs/screenshots/day-chat-seals.webp),
[the vote](docs/screenshots/vote.webp), [a player who dropped offline, as everyone sees it](docs/screenshots/interrupt-observer.webp),
[the result](docs/screenshots/ended.webp), [the night log with what was seen and what was true](docs/screenshots/end-night-log.webp),
[the Phoenix burning](docs/screenshots/ended-burning.webp), [the command palette](docs/screenshots/palette.webp),
[eight players on a phone](docs/screenshots/phone-night-eight.webp), [video tiles in the lobby](docs/screenshots/video-lobby.webp),
[a cut player's frozen picture, as the others see it](docs/screenshots/video-cut-observer.webp).

## Run it

```bash
npm install
```

```bash
npm run dev
```

`npm run dev` starts Convex and Vite together. The first run asks you to log in to Convex or choose a local
deployment, and writes `VITE_CONVEX_URL` to `.env.local`. Without an account:

```bash
CONVEX_AGENT_MODE=anonymous npx convex dev
```

Players sign in with Google ([docs/auth.md](docs/auth.md)). On a local backend, allow development users instead, then
use "Continue as a development user" on the sign-in screen:

```bash
npx convex env set AUTH_DEV_BYPASS 1
```

Other scripts: `npm test` (engine, registry and sign-in tests), `npm run typecheck`, `npm run build`.

Video is optional: set `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` on the backend
(`npx convex env set …`, see [docs/deploy.md](docs/deploy.md)). `npm run e2e:video` then checks the call end to end in
three browsers with fake cameras.

Every push to `develop` is deployed to the Convex development deployment, which also serves the web app:
[docs/deploy.md](docs/deploy.md).

Play-testing against a running local backend with `AUTH_DEV_BYPASS` set (`sim/`):

```bash
npx tsx sim/smoke.ts                                   # a whole game over MCP, plus auth checks
npx tsx sim/presets-check.ts                           # presets through the real server: save, load, ownership, import
node e2e/presets.cjs                                   # presets in a real browser (needs `npx vite` too)
npx tsx sim/baseline.ts sim/tournaments/stage2-mechanics.json 20000   # random-play baselines per deck and rules
npx tsx sim/deal-uniformity.ts 2000                    # deal uniformity through the real server
npx tsx sim/tournaments/make-stages.ts                 # regenerate the play-test deck files
```

To try it alone, create a room, add two or more practice bots, and start. Bots never decide anything, so they play the
forced random moves.

## Where things are

| Path | What |
| --- | --- |
| `shared/roles.ts` | Roles as data: team, night steps built from primitive effects, vote modifiers, win rule |
| `shared/settings.ts` | Table rule variants, their defaults and descriptions |
| `shared/engine.ts` | Pure game logic: deal, plans, running a night script, forced moves, dawn, the vote, who wins and why |
| `shared/commands.ts` | The command registry, `availability()`, and `toolDefinitions()` for MCP |
| `convex/mcp.ts`, `convex/agent.ts` | The MCP server and what an assistant reads |
| `convex/userAuth.ts`, `convex/identity.ts` | Google sign-in for people (Better Auth) and who is calling ([docs/auth.md](docs/auth.md)) |
| `convex/mcpAuth.ts` | Assistants' credentials: keys and the app's own OAuth 2.1 server |
| `convex/presence.ts` | Heartbeats, liveness and the gate every command, view and future media channel goes through |
| `convex/commands.ts` | The single `run` mutation every change goes through |
| `convex/rooms.ts` | The per-viewer room query: the only place hidden information leaves the server |
| `convex/game.ts`, `convex/timers.ts` | The night's resolution, day transitions, and their scheduled ends |
| `src/palette/` | The command palette and its argument pages |
| `src/components/` | Shell (layout), Table (the circle), PlanBuilder (conditional plans), SidePanel |
| `src/cards/` | The role cards: palette, silhouettes, the card component and its validator ([guide](docs/design/avatars.md)) |
| `sim/` | Play-test harness: smoke test, baselines, deal check, AI tournaments (`arena.ts`) |

See [docs/architecture.md](docs/architecture.md) for the roster, night actions and the night order, the primitives, the rule settings,
the order in which a game is decided, how to add a role, and secrecy. The design rationale is in
[docs/design/synthesis.md](docs/design/synthesis.md); the owner's binding requirements in [docs/design/owner-directions.md](docs/design/owner-directions.md).
