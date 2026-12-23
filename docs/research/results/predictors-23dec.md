# Rival predictors, 23 December 2026

Ten principles forecast rosters blind, before their games. 90 rosters were forecast; 58 had 8 or more later games (1,031
games). How it works: [PREDICT.md](../../gym/PREDICT.md). Skill is measured against "every deck is the average deck" (0).

## Which principles worked

| principle | rosters | skill as given | after removing its lean | against unprimed (Opus, as given) |
|---|---|---|---|---|
| habits | 58 | +0.02 | +0.14 | +0.02 (-0.03 to +0.06) |
| incentives | 55 | -0.02 | +0.14 | +0.02 (-0.04 to +0.08) |
| playout | 58 | -0.01 | +0.13 | +0.01 (-0.05 to +0.06) |
| levelk | 58 | -0.01 | +0.13 | +0.03 (-0.02 to +0.07) |
| headcount | 55 | -0.03 | +0.13 | +0.00 (-0.04 to +0.05) |
| information | 58 | -0.06 | +0.13 | -0.02 (-0.06 to +0.02) |
| unprimed (control) | 58 | -0.02 | +0.12 | |
| movement | 58 | -0.05 | +0.12 | +0.00 (-0.05 to +0.06) |
| defaults | 27 | -0.12 | +0.08 | -0.07 (-0.15 to +0.02) |
| precedent | 27 | -0.15 | +0.05 | -0.11 (-0.28 to +0.06) |

- **No principle beat the unprimed control.** Every range against it includes zero.
- **None beat the average deck as given.** All did once their steady lean was removed, but nearly all of that gain is in
  how far votes pile up. On win shares it is small (0.00 to +0.09), and on flip rate there is none.
- **Reasoning beat past results on win shares.** Precedent was clearly worse than the control there (-0.27, range -0.50 to
  -0.06). It mostly had results from the older rules, so this does not show that precedent fails within one set of rules.
- **Opus forecast far better than Sonnet**: +0.03 on 58 rosters against -0.35 on 17.
- **Nobody foresaw one card's effect.** Over 95 pairs of decks one card apart, the best direction rate was 54%, by the
  average-deck guess itself. Guessing gives 50%.
- **Shared miss:** Pyre won 21% on average (forecast 26% by the ensemble that had partly learned this, 35% at first).
  Centaurs and Werewolves each won 40% (forecast 35%). Pyre won no game in 10 of the 58 rosters (8 to 17 games each).

## What makes a draw flip

47% of 516 replayed draws changed winner. When both replays put the same player on top of the vote, the winner repeated
84% of the time; otherwise 22%. Of about 30 features of the draw, the strongest were a Cutpurse dealt (+16 points,
p = 0.02), three or more Werewolf-team seats (+11, p = 0.01) and a Rustler dealt (-10, p = 0.01). The Cutpurse decks swap
out the Rustler, so those two are partly one effect. With 30 features tried these are leads to test: earlier leads of the
same size faded as games came in.

## Next run

- Use four Opus forecasters (habits, incentives, levelk, unprimed). Ten principles on two models cost about 2 million
  tokens a round and added nothing measurable.
- Use forecasts to rule out decks that look lopsided. Settle one-card choices with games on both sides.
- Give `precedent` one more try now that 58 rosters have results under today's rules.
- Try principles that start from the vote: who the table piles on, and whether that differs between replays.

Limits: many of the 58 decks share most cards, so the ranges above are too narrow. Most have 8 to 20 games.
