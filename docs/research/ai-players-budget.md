# AI players: simulation budget and calibration

The meter is `sim/budget.ts`. Every model call made by `sim/ai-runner.ts` records its CLI-reported list-price cost in
[ai-players/budget.json](ai-players/budget.json), which is committed with the results. The runner refuses to start a
game whose projected cost would pass the cap, caps each call with `--max-budget-usd 0.6`, prints the total after every
game, and exits at once if the CLI reports a usage or rate limit. Games run one at a time. Within a game, one round's
calls run in parallel.

## The cap and the calibration

- The owner allowed at most 20% more of the weekly limit. The working calibration from last week: about $1,740 of
  list-price estimates used about one whole weekly limit, so 1% is about $17 and 20% is about $340.
- Hard cap on player, judge and tagger calls: **$220**. The remaining about $120 covers this session's orchestration
  and the feature build.
- Nobody here can read the quota meter. If the calibration is badly off (a rate-limit warning), the runner stops and
  the parent is told.

## Calibration pilot (1 Dec, 3 games, built-in research presets, all seats Opus at medium effort)

| Game | Seats | Cost | Model calls | Day messages | Wall time | Winner |
| --- | --- | --- | --- | --- | --- | --- |
| Little Pyre | 5 | $1.21 | 30 | 19 | 129 s | Pyre (Phoenix burned) |
| Pyre Six | 6 | $1.88 | 37 | 24 | 196 s | Werewolf team |
| Shadow Court | 7 | $1.81 | 42 | 27 | 161 s | Werewolf team |
| **Total** | | **$4.90** | 109 | | | |

Last week's harness cost $2.92 (5 seats), $3.69 (6) and $5.04 (7) per game, with 30-42 day messages. This one costs
about half as much for 19-27 messages, with no polling and no idle wake-ups.

By decision type (pilot means):

| Turn | Calls | $ per call | Seconds per call | User message (chars) | Output tokens (thinking) | Cache read / write tokens |
| --- | --- | --- | --- | --- | --- | --- |
| Plan | 18 | 0.050 | 6.4 | 1,480 | 341 (117) | 5,067 / 5,296 |
| Speak | 73 | 0.045 | 14.8 | 4,000 | 1,258 (897) | 9,182 / 2,218 |
| Vote | 18 | 0.041 | 6.6 | 8,000 | 370 (276) | 9,178 / 3,932 |

## Waste found and fixed

1. **One-hour cache writes.** In print mode the CLI wrote every request's new tail to the 1-hour cache, at 2x input
   price, and nothing read it again. It now runs with `FORCE_PROMPT_CACHING_5M=1`, so writes cost 1.25x. Checked on a
   live call: `ephemeral_5m_input_tokens` only. This removes about a third of each call's write cost, about 15% of a
   game.
2. **Parallel cold starts.** At the deal, every seat's plan call started together, before the shared system prompt
   was cached, and several of them paid to write it (plan calls averaged 5.3k write tokens). The runner now sends the
   first call with a new system prompt alone, and the others once it has returned.
3. **Talk volume** (not changed): no seat ever passed. Every seat used its 4 messages in about 4 speaking turns. That
   is the over-talking failure the intelligence loop tests (a "pass when you have nothing new" heuristic). The caps
   bound it. Output (mostly thinking) is half the cost of a speak turn and is what buys the intelligence, so effort
   stays at medium for evidence games.

## Projection

After fixes 1 and 2: about $1.1 (5 seats), $1.4 (6), $1.6 (7) and $1.9 (8) per game. With about $214 left that is
about 130-150 games. Planned split (sequential stopping throughout):

| Step | Budget | Games (about) |
| --- | --- | --- |
| Intelligence loop: varied games, mining, heuristic A/B on fixed scenarios | $80 | 55 |
| Rosters and new mechanics (P1-P9 in [ai-players-predictions.md](ai-players-predictions.md)) | $115 | 75 |
| Reserve (judges where a verdict needs them, reruns) | $20 | |

The running totals are in [ai-players/budget.json](ai-players/budget.json). The final figures are in
[ai-players-results.md](ai-players-results.md).
