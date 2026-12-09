# Gym worker: how a cloud thread runs gym games (and how to pause/resume)

Design: docs/design/gym.md. This page is the operating procedure. Everything runs in a cloud container, never on Chris's PC.
Shared state lives in `/mnt/project-files/gym/` (GYM_HOME): the append-only ledger, claims, raw runs and status.md.
Several worker threads can run at once; claims stop them from playing the same game twice.

**One queue, two goals.** Every game the gym plays is evidence for roster balance AND for player skill: the fold and
`sim/gym/joint.ts` fit roster, draw and seat-player terms together over every valid ledger row, whatever campaign
queued it. There is no separate census runner any more (the 9 Dec census games are imported as campaign
`census-g0`). Player experiments are campaigns in this same queue, never a second pipeline. If games are ever played
outside the gym (an ad-hoc A/B), import them so they count: `npx tsx sim/gym/cli.ts import --dir <folder of game
dirs> --campaign <id>` (idempotent; the roster is matched by deck and full rules).

## Resume prompt (give this to a new thread)

> Run the Centaur Werewolf training gym as a worker: follow docs/gym/WORKER.md on branch develop (or the branch named
> in /mnt/project-files/gym/BRANCH if present). Run games until the gym says STOP, PAUSED, BUDGET or NOTHING, or
> until you hit a usage limit. Then record, write status, and stop.

## Setup (once per container, ~2 min)

```sh
cd /home/user/Centaur-Werewolf && git fetch origin && git checkout $(cat /mnt/project-files/gym/BRANCH 2>/dev/null || echo origin/develop)
npm ci
env -u CONVEX_DEV_DEPLOY_KEY NODE_USE_ENV_PROXY=1 CONVEX_AGENT_MODE=anonymous nohup npx convex dev > /tmp/convex.log 2>&1 &
# wait for "Convex functions ready" in /tmp/convex.log (if the first run crashes downloading the dashboard, kill and rerun)
npx convex env set AUTH_DEV_BYPASS 1 && npx convex env set AI_BATCH_MS 900000
export GYM_SESSION=<short unique name, e.g. w2>      # names your ledger files; use the same one all session
```

Never unset the claims or edit ledger files: they are append-only and shared.

## Loop

1. `npx tsx sim/gym/cli.ts next --slots 20 --start` claims games that fit in 20 seats, starts their runners, and
   prints one line per seat: `model<TAB>prompt`. If it prints STOP, PAUSED, BUDGET or NOTHING, go to "Ending".
2. Within a minute, launch ONE general-purpose subagent per printed line, **all in a single message** (the Agent tool
   blocks; seats launched later leave a game with dead seats). Use the line's model (`opus` or `sonnet`) and its prompt verbatim.
3. When they have all returned: `npx tsx sim/gym/cli.ts record` (appends ledger rows, copies raw runs to GYM_HOME).
4. `npx tsx sim/gym/cli.ts spend --tokens <sum of subagent_tokens> --seats <number of subagents>` (the meter).
5. Go to 1. Every ~5 batches run `npx tsx sim/gym/cli.ts status` and glance at invalid games.

What `next` hands out (campaign file options, see docs/design/gym.md section 5.4): by default **depth-first** (up to
`perBatch` = 4 replays of the draw that is furthest along, then the next draw), each game seated with **distinct
family members** and an independently drawn model per seat, so each draw's replays compare different players on the
same position and mixed tables measure Opus against Sonnet.

A batch takes 3-5 minutes. If a usage/rate limit message appears, that is the normal end: go to Ending.

## Ending

`record`, then `status` (writes /mnt/project-files/gym/status.md, including the joint fit with default penalties).
For a write-up, run the full fit with penalty selection and intervals:
`npx tsx sim/gym/joint.ts --cv 5 --boot 200 --out joint.md --json joint.json` (about 3 minutes). Do not start games after `policy.stopNewGamesAt`
(the CLI refuses). Claims of games that never finished expire after 45 minutes and are played again by someone else.

## Pause / resume

- Pause everything: `npx tsx sim/gym/cli.ts pause` (workers finish their current batch, then `next` says PAUSED).
- Resume: `npx tsx sim/gym/cli.ts resume`, then start worker threads with the resume prompt above.
- To spend a fresh quota window: update `stopNewGamesAt` (and campaign) in gym/policy.json via a PR, then resume.
