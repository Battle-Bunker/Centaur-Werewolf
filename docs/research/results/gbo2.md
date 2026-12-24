# Campaign gbo2, 24 December 2026

> Interim, 664 counted games at 13:33 UTC; the run was still going. Live talk (epoch gym-3): do not pool with gbo1.

The first balance run under live talk, and the first that measures skill: Opus, Sonnet and Haiku seats, and every second night
played once per team with that team (as it stood at dawn) all on Opus and the rest on a weaker model. How and why each step was
taken: [JOURNAL.md](../../balance/JOURNAL.md). Every row: `npx tsx sim/balance/report.ts`.

"Follows" is the share of those skewed games that the favoured team won; about 35% if skill did nothing.

## Findings

1. **Skill decides under live talk.** The favoured team won 245 of 375 skewed games (65%): 71% against Haiku, 58% against Sonnet. An
   all-Opus team wins 47 points more often (+- 3) than the same seats facing one. The old talk gave 24 (Opus against Sonnet only).
2. **Rosters do not differ measurably in how much they reward skill** (chi-square 11 on 19 degrees of freedom). So choose a roster
   for balance; every one of these rewards skill.
3. **A true mirror does not blunt skill.** With the Moonsage (TS7, AS6) the favoured team won 31 of 45; with the Blinkered Sage in
   its place (BL7, BL6) 32 of 53. The designer predicted 10 or more points for the Blinkered Sage; it is 9 the other way.
4. **How many players each team gets decides a night more than which cards are in the deck.** Two Werewolves against two Centaurs at
   five seats: Werewolves 75%. A lone Centaur never won in 50 games.
5. **Making those sizes the same every night does not help.** "One of each in the centre" (`mixedCentre`, optional, off) steadies
   the sizes, but everybody then knows them, and a lone Werewolf is hunted down. On nights of 4 Centaurs, 1 Werewolf and
   2 Pyre at seven seats: 32/41/26 without the rule (34 games), 56/15/28 with it (39). Not knowing how many Werewolves there are is
   part of what keeps the game even.

## Rosters

| roster | seats | games | Centaur / Werewolf / Pyre | chance balanced | follows |
|---|---|---|---|---|---|
| DF5 Two-Foal Pale Pyre (preset) | 5 | 54 | 30 / 43 / 28 | 99% | 19 of 30 |
| AS6 Assayer Six | 6 | 48 | 27 / 42 / 31 | 99% | 20 of 30 |
| TS7 Two-Foal Seven with an Ostler | 7 | 24 | 29 / 46 / 25 | 97% | 11 of 15 |
| P7 Pyre Seven (preset) | 7 | 39 | 23 / 38 / 38 | 99% | 12 of 22 |
| P8 Pyre Eight (preset) | 8 | 43 | 40 / 30 / 33 | 98% | 14 of 24 |
| BL6 Assayer Six with a Blinkered Sage | 6 | 55 | 24 / 53 / 25 | 92% | 22 of 32 |
| PF5 Pale Little Pyre | 5 | 36 | 44 / 47 / 8 | 90% | 15 of 21 |
| PY6 Pyre Six (preset) | 6 | 17 | 24 / 65 / 12 | 89% | 6 of 10 |
| XP8 Pyre Eight, one of each in the centre | 8 | 45 | 38 / 24 / 40 | 99% | 14 of 23 |
| XD5 / XP7 / YE5, one of each in the centre | 5, 7, 5 | 51 / 39 / 31 | 53/27/20, 56/15/28, 58/13/35 | 85, 77, 76% | 50 of 72 |

"Chance balanced" is pulled to the average roster, so it flatters decks with few games or a lopsided raw share.

## Limits

- Nights are random, so cards that need aiming look weaker than with people.
- AI players see the same rules text; people may use the known team sizes less well than they do.
- About 3% of games lost a player (mostly Haiku) and were set aside.
