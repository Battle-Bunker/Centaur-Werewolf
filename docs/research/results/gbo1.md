# Campaign gbo1, 23 December 2026

> Measured with the old talk (all seats writing at once, messages released together, 4 each), which was replaced on
> 24 December 2026. Do not pool with later games; see docs/balance/JOURNAL.md.

The first full run of [Game Balance Optimisation](../../balance/README.md). 1,155 games in about 2.5 hours, played by Opus
5.6 and Sonnet 5.6 in equal numbers; 1,122 count (9 invalid, the rest used an older version of a card). 67 rosters, nights
drawn at random, each night usually played twice. Every row: [gbo1-scoreboard.md](gbo1-scoreboard.md).

"Balanced" means each of three teams wins between 17% and 53% of games. "Flips" counts replays of the same night that a
different team won, so it measures how much the day matters. The average deck flips 48%.

## Best rosters

| roster | seats | games | Centaur / Werewolf / Pyre | chance balanced | flips |
|---|---|---|---|---|---|
| DF5 Two-Foal Pale Pyre | 5 | 48 | 42 / 29 / 29 | 94% | 15.7 of 25 |
| PF5 Pale Little Pyre | 5 | 41 | 34 / 37 / 29 | 96% | 10.3 of 23 |
| AS6 Assayer Six | 6 | 26 | 38 / 38 / 27 | 82% | 7 of 13 |
| CA8 Stoked Eight with all three One Night swappers | 8 | 44 | 41 / 34 / 25 | 88% | 14.8 of 24 |
| P8 Pyre Eight (the current preset) | 8 | 41 | 37 / 41 / 27 | 91% | 7.5 of 23 |
| CD8 Two-Foal Eight with a Cutpurse | 8 | 35 | 46 / 26 / 31 | 76% | 12.5 of 19 |

These were picked as the best of 67, so expect them to look a little worse when played again. In the games after its first
16, DF5 went 47 / 28 / 25 (32 games) and CA8 50 / 32 / 18 (28 games). **No seven-player deck is balanced yet**; the best is
at 45%.

## Findings

1. **The One Night cards are the best addition.** Of the 13 decks with 16 or more games and a 75% or better chance
   of balance, five hold a Cutpurse, Ostler or Wrangler (CA8, CD8, CA5, TW5, TS6). They do not
   suit every deck: a Cutpurse alone left the Pyre at 13% in CU5, and TW8 gave the Pyre nothing in 12 games.
2. **A second Foal probably makes the day matter more.** DF5, DF8 and DP8 flipped 30 of 52 replays, their parents 23.8 of 55:
   14 points, standard error about 10. A second Sage does not help.
3. **The Pyre is the weakest team** (23% overall). The Stoker does not fix that: 22% over the seven Stoker decks with 16 or more games. The Brander
   suits five seats (15 of 45) and fails at eight (2 of 29).
4. **The winner follows the table's top suspect.** When both replays pile on the same seat the same team wins 84% of the
   time, otherwise 22%. No feature of a night predicts flips well enough to use.
5. **Forecasters rule decks out, not in.** No principle beat an unprimed forecaster; nobody foresaw what a one-card swap
   would do. See [predictors-23dec.md](predictors-23dec.md).
6. **Opus plays better than Sonnet** by about half a logit, as on 9 December. The player styles are close to equal (the
   intervals of all but the Gambler as a Werewolf, the Sphinx as a Centaur and the Mouse as the Pyre include zero).

## Limits

- Nights were random, so cards that need aiming (Lure, Brander, Ember-Carrier, Stoker, Mirage) may be stronger in real play.
- Two Echo nights came out differently on replay for an unknown reason. The check threw those games out.
- Some seats read a cut-off first turn, and a few listed files against the rules. In 314 games checked, no answer named a player from another
  game. The next run should give each seat a folder it cannot leave.

## Next run, first

1. Seven seats: CA7, CD7, CP7 and TS7, 16 games each.
2. DF5, CA8 and AS6 on new draws, with nights the players plan themselves.
3. Find why some Echo nights do not replay identically.
