# Cheaper AI tier: quality check (9 Dec 2026)

Open item 4 in `ai-players-results.md`: what does a cheaper model cost owners in play quality?
We ran Opus, Sonnet and Haiku seats on the **same deals** with prompt pack v2 and compared them.

## Result in one paragraph

All three tiers play legal, coherent games: almost no missed turns (1 in ~290-450 per arm) and no bad JSON.
The difference is in judgement. Opus Centaurs voted for a Werewolf-team seat 78% of the time, Sonnet 53%, Haiku 64%
(small samples). A blind Opus judge ranked Opus's game best in 6 of 10 deals and above Sonnet in 8 of 10, and scored
Haiku lowest on discipline and deception: Haiku Werewolves repeatedly gave the pack away out loud. **Sonnet is a
playable fast tier with visibly weaker reasoning; Haiku is not good enough to ship as a seat** without fixes for
role leaks.

## Method

- 30 games: 11 Opus, 11 Sonnet, 8 Haiku. Recommended presets at 5, 6, 7 and 8 seats, seeds 101-103.
  Each deal (`setup.fixDeal` with the same deal seed and night seed) was played once per arm, so arms are paired.
  Haiku has no 8-seat games (the one attempt hit the session's subagent limit and was dropped).
- Real server (local Convex backend) and the real runner, `sim/ai-runner.ts --brain file`. Every seat is one
  persistent subagent on the arm's model answering the runner's request files via `sim/ai-seat-wait.mjs`.
- Vote accuracy: share of Centaur-team votes that landed on a seat ending on the Werewolf team, across deals with
  at least one Werewolf held (one 5-seat deal had none and is excluded).
- Judge: one Opus subagent per deal read all arms' games for that deal blind (labels shuffled), with the true cards,
  night log and chat, and scored reasoning, rules, discipline, deception, voting and overall (1-10), plus a rank.
  The judge is Opus, so it may favour Opus-style play.

## Numbers

| | Opus | Sonnet | Haiku |
|---|---|---|---|
| Games | 11 | 11 | 8 |
| Centaur votes on a wolf-team seat (all wolf deals) | 25/32 (78%) | 17/32 (53%) | 14/22 (64%) |
| Same, on the 7 deals all three played | 19/22 (86%) | 14/22 (64%) | 14/22 (64%) |
| Missed / bad answers | 1 / 0 | 1 / 0 | 1 / 0 |
| Messages per game, mean length (chars) | 23.5, 222 | 21.4, 189 | 18.5, 160 |
| Judge overall (1-10, mean) | 6.6 | 5.4 | 4.3 |
| Judge discipline / deception | 6.3 / 7.0 | 5.7 / 5.9 | 3.6 / 3.5 |
| Judge rank, 3-way deals (mean, wins of 8) | 1.4, 5 | 1.9, 2 | 2.75, 1 |

Winners per arm are too few to read a team balance from (Opus C5 W3, 3 Pyre burnings; Sonnet C4 W4, 3 burnings; Haiku C4 W2, 1 burning, 1 no winner).

## What the judge saw

- **Haiku: role leaks.** Werewolves said things like "I'm the lowest wolf, so I took the first centre role on the
  census" and "claiming Moonsage, since I'm the lowest pack seat" (two games). Two Haiku wolves claimed the same
  centre role. Kindlers stated census-only facts. A Sage claim reported a team ("Centaur team"), which no Sage sees.
  Pack v2's claim-split rule is being *said aloud* rather than followed silently.
- **Sonnet: rule slips under pressure.** Forgetting that Moonsage / Hollow Sage show as a Sage ("the real Sage is in
  the centre"), an impossible "saw the Moonsage" look, wrong Sentry neighbours, players voting against their stated
  plan, a confessed Lure. Most games still hang together.
- **Opus: subtler errors.** Vote splits between two correct Centaurs, a Stray Herder forgotten as a possible liar,
  "killing a Kindler hands the wolves the win" when no Phoenix was held. Opus wolves' lies were the strongest.

## Caveats

- Small n (8-11 games per arm, one game per deal). Vote accuracy swings a lot per game.
- Effort was not controlled: subagents can't set it, so Sonnet ran at default effort, not the production fast
  tier's low effort. Production Sonnet-low is likely somewhat worse than shown here.
- Seat agents remember their own earlier turns and run under the Claude Code agent system prompt, unlike the
  production per-call setup. Fair play (no peeking at other seats' files) was enforced by instruction only.
- Timers were raised locally so slow seats were not cut off; production timing differs.
- Cost was not metered (no API key in the cloud). Estimates from `ai-players-cost.md`: about $0.30 per 8-seat game
  for Sonnet low, $0.04 for Haiku, $1.10 for Opus medium.

## Recommendation

- Keep Opus as the default seat. Offer Sonnet as the fast tier; it is about 4x cheaper and still coherent, at the
  cost of noticeably worse Centaur votes and some rule slips.
- Don't offer Haiku yet. If wanted, first make the pack v2 claim-split rule say "never mention it" and re-test
  wolf leaks; a 10-game Haiku vs Haiku-fixed run would show whether that is enough.
- A confirming run of Sonnet at low effort (needs an API key or signed-in CLI, so not from these cloud seats) would
  pin down the real fast tier.

Data: `tier-check.json` (per-game rows with judge scores and mistakes).
