# Predicting a roster before it is played

Ten rival predictors forecast how a roster will play before the gym plays it. Each is a fresh subagent primed with ONE
principle ([gym/predictors/](../../gym/predictors/)). Their numbers are registered in the shared ledger, scored on the
games that follow, and compared, so that over time we learn which way of thinking about a deck is worth trusting. The
combined forecast is the scheduler's prior: which candidates deserve games first.

Everything runs through `npx tsx sim/balance/predict.ts` (arithmetic and tests: `sim/balance/predict-math*.ts`).

## When to run it

**Not by default.** Two rounds (123 roster forecasts, 68 with enough games to score) found no forecaster that dependably beats "every roster is the average roster"
([23 December](../research/results/predictors-23dec.md), [24 December](../research/results/predictors-24dec.md)).
`sim/balance/prior.ts` already supplies that average, free.

| Question | Forecast? |
| --- | --- |
| Many more unplayed rosters than the run can play: which first? | Yes, one batch: `--principles incentives,levelk`, win shares only. A weak hint; never drop a roster on it |
| Did a principle's lead hold up? | Yes, with that same batch, scored once 20 or more rosters have 20 games each |
| Which rosters flip, or reward skill? | No. Forecasts were 17 points too low on flip rate and 32 on sway |
| What does swapping one card do? | No. Right 54% of the time at best, where guessing gives 50% |
| Is this roster balanced? | No. Play it |

Tokens do not decide this: a batch of 11 rosters with four forecasters costs about 380k, less than one game. What counts is
whether an answer would change what you do. If not, skip it.

## What is predicted

For each roster, a best estimate and an 80% range for:

| Measure | Meaning |
| --- | --- |
| `centaur`, `werewolf`, `pyre` | share of games each team wins |
| `flip` | chance that two games on the same draw end differently (how much the day decides) |
| `accuracy` | share of Centaur votes that land on the Werewolf team |
| `pile` | share of votes on the most-voted player |
| `sway` | how much more often a team wins as the all-strong side ([SKILL.md](../balance/SKILL.md)); scored in its own column from 6 skewed games, outside the overall skill |

## The round

1. **Brief.** `predict.ts brief --batch <new id> --rosters A,B,... [--epoch E]` with up to 16 rosters. It writes one brief
   per principle and model to `/tmp/predict/<batch>/` and prints one line per predictor: `model<TAB>prompt`.
2. **Launch** one general-purpose subagent per line, prompt verbatim, model as given, all in one message (at most 20 at
   once). They take under a minute. About 100k tokens each, so 2M for 16 rosters; `--models opus` halves it.
3. **Register.** `predict.ts register --batch <id>` stores the answers, adds the statistical predictors and the
   ensembles, prints the ranking and writes `$GYM_HOME/predictions-rank.json` (`{roster: chance of balanced}`).
4. **Play.** Nothing has to wait: only games recorded after a prediction was registered count for it.
5. **Refresh and score** between waves of games: `predict.ts refresh` recombines the registered answers using what the
   results taught about each predictor; `predict.ts score` rewrites `$GYM_HOME/predictions.md`.

Predict again when a role's logic changes: predictions carry the deck's role versions and only meet games of the same ones.

`npx tsx sim/balance/flip.ts` asks a related question of the games already played: which features of a deal and night go with
a winner that repeats. Its leads are worth a one-card roster contrast, not a conclusion.

Line-up of the 24 December batches: `--models opus --principles habits,incentives,levelk,unprimed`. On 23 December ten principles on two models
did no better ([results](../research/results/predictors-23dec.md)). Add others to test a new idea.

## Keeping it honest

- **Blind.** A brief holds rules, role texts, deal frequencies and sample deals. It never holds a result of a roster it asks
  about. Only the `precedent` principle sees results, and only of rosters outside its batch, so split tested rosters
  between batches. Never paste results into a predictor's prompt.
- **First answer counts.** Rows are append-only and the first row with an id wins.
- **Statistical members** (`base-rate`, `similar-decks`), corrections and weights leave the predicted roster's own games out.
- **`own-past`** is the exception: after a card changes, it says the deck will do what it did before the change. It is the
  forecast to beat for a rule change. Predictors still never see the deck's own results.
- **Backtests** (`brief --backtest --epoch <old epoch>`) ask about games that already exist. Run them from a checkout of the
  rules those games were played under. They are always reported apart from real forecasts.

## Reading the scoreboard

- **Skill** is measured against `base-rate`, which says every deck is the average deck, within +-18 points. Rosters differ by far
  less, so a forecaster scores above 0 just by stating a narrower range. Above 0 is therefore not yet knowledge of the deck.
- **After correction** is the table that tells principles apart: each predictor's steady lean is removed using the other
  rosters, and what is left is whether it can tell decks apart.
- **Foreseeing one card** compares pairs: one deck before and after a card changed, or two decks one card apart. Each side
  needs a forecast and 8 later games. Forecasts from before a change keep their own games, so brief and register a deck
  again once the change lands.
- With fewer than about 15 scored rosters the ranges overlap. Do not crown or drop a principle on less.

## Improving the principles

After a round with new results, for each principle ask what its misses have in common (its `reason` lines are in the
ledger, its briefs and answers in `$GYM_HOME/predictions/<batch>/`), then:

- **Revise** a principle by editing its text and raising `rev`. The new revision is a new predictor on the scoreboard. Write
  what results in general taught ("these players burn the Phoenix more often than the rules suggest"), never one
  roster's numbers.
- **Retire** one (`retired: true` in its header) when its range after correction lies below the control `unprimed`.
- **Add** one when several predictors miss in the same way for a reason none of them considers.
- Keep `unprimed`: it shows whether principles help at all.
