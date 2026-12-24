# Rival predictors, 24 December 2026 (run 3, live talk)

Four Opus forecasters gave blind forecasts for 33 rosters. Ten rosters have 8 or more later games (284 games). How it works:
[PREDICT.md](../../gym/PREDICT.md). Earlier round: [predictors-23dec.md](predictors-23dec.md).

## Did anyone beat "every roster is the average roster"?

Mean log score per roster against the average roster as it was known before the games. The scoreboard gives that average a
range of +-18 points. Rosters differ by far less (`sim/balance/prior.ts`), so the fair rival is the same average stated more
tightly, +-6 points (standard deviation 5). Best and worst of the four forecasters:

| measure | said | happened | average, wide range | average, tight range |
|---|---|---|---|---|
| Centaur share | 36% | 32% | +0.09 to +0.33 | +0.04 to +0.28 |
| Werewolf share | 39% | 41% | +0.11 to +0.25 | -0.05 to +0.09 |
| Pyre share | 24% | 27% | +0.23 to +0.33 | +0.06 to +0.16 |
| flip rate | 44% | 61% | -0.44 to -0.16 | -0.18 to +0.10 |
| sway | 14 points | 46 points | -1.56 to -1.23 | -1.51 to -1.18 |

- **Win shares: slightly, not proven.** All four win on the scoreboard, partly by stating narrower ranges. Against the tight average little is left.
- **Can they tell rosters apart?** `incentives` and `levelk` ordered the win shares better than shuffled forecasts would
  (correlation 0.50 to 0.83, p 0.01 to 0.13); `habits` and `unprimed` mostly did not. Do not lean on it: ten rosters, many
  comparisons, and the observed shares differ between rosters (standard deviation 9 to 12 points) no more than chance alone would
  make them (standard error about 11). Agreement that close with mostly noise is partly luck. On 23 December, with 58 rosters, no principle beat `unprimed`.
- **Flip rate: no.** Too low by 17 points, and no significant order.
- **Sway: no, badly.** Every forecaster said 10 to 18 points for every roster. `incentives` and `levelk` got
  the order partly right (p 0.01 and 0.03) over that tiny range, but the games themselves cannot yet tell rosters apart in sway. Even the average, a guess of 35 set by hand, was nearer.

## Cost

About 1.1M tokens for 33 rosters, or two games of the 284 (a game costs about 0.56M). So tokens are not the
argument against forecasting. The argument is that no decision is known to be better for it, and that its sway numbers were wrong.
