# Running family census waves in a cloud session

The generation-0 census (docs/design/ai-family.md, section 9): games where the eight seed members
(`gym/family/players/`) are seated without replacement. `sim/gym/census.json` (written by `census-spec.mjs`) lists
490 games in 140 waves. Odd waves are 4 five-seat games (20 seats), even waves 3 six-seat games (18 seats); the
`model` field of each game says which model its seat agents use (opus or sonnet). A session can run 20 seat
subagents at once, which is one wave.

## Once per session

```sh
npm install --no-audit --no-fund
unset CONVEX_DEV_DEPLOY_KEY            # never push to the cloud deployment
(NODE_USE_ENV_PROXY=1 CONVEX_AGENT_MODE=anonymous nohup npx convex dev > /tmp/convex.log 2>&1 &)   # wait for "functions ready"
CONVEX_AGENT_MODE=anonymous npx convex env set AUTH_DEV_BYPASS 1
CONVEX_AGENT_MODE=anonymous npx convex env set AI_BATCH_MS 900000
```

## Per wave

1. Start the runners: `sim/gym/wave.sh sim/gym/census.json sim/runs/census /tmp/gq c7-1 c7-2 c7-3 c7-4`
2. At once, in ONE message, start one subagent per seat (seats 0..n-1 of every game) on the game's model, with the
   prompt in `sim/gym/seat-prompt.md` (replace LABEL and SEAT). The night timer is 150 s from the start, so do not
   delay. Agents started in separate messages leave the game with one live seat.
3. When all agents return (about 4 minutes), check each `sim/runs/census/<label>/game.json` (`errors` should be
   empty) and copy the game directories to `/mnt/project-files/gym/census/` so they outlive the session:
   `mkdir -p /mnt/project-files/gym/census/ && cp -r sim/runs/census/c7-* /mnt/project-files/gym/census/`

A game already in `sim/runs/census/<label>/game.json` is skipped, so a wave can be re-run safely. Before starting a
wave, check that `/mnt/project-files/gym/census/<label>/` does not exist yet (another session may have played it).
About 85k subagent tokens per seat per game.
