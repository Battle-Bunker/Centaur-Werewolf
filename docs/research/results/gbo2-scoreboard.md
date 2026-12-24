# Balance scoreboard, 2026-12-24T15:02Z (epoch gym-3)

977 valid games (39 invalid) of 26 rosters, 235 in the last hour, about 568M seat tokens. Overall: Centaurs 38%, Werewolves 36%, Pyre 27% of the games of decks that hold them; replays of the same night ended differently 56% of the time (272 replays).
Seats: claude-sonnet-5-6 1927, claude-opus-5-6 2097, claude-haiku-5-5 2100.

## Rosters

Best first. Good = P(balanced) x follows. Follows: skewed games that the favoured team won, which takes both an open night and a skilful win. Sway: points by which a team wins more often with all the strong players than against them, pulled to the average while games are few (details and intervals: sim/balance/skill.ts). P(balanced) and flips are pulled to the average roster as strongly as the ledger asks (sim/balance/prior.ts), so rows differ less than their raw shares.

| roster | name | seats | games | Centaur | Werewolf | Pyre | P(balanced) | flips | follows | sway | good |
|---|---|---|---|---|---|---|---|---|---|---|---|
| DF5 | Two-Foal Pale Pyre | 5 | 74 | 28% | 41% | 30% | 99% | 11.7/22 | 28/42 | +70 | 0.66 |
| PF5 | Pale Little Pyre | 5 | 45 | 40% | 42% | 18% | 97% | 6.3/15 | 19/27 | +68 | 0.66 |
| TS7 | Two-Foal Seven with an Ostler | 7 | 58 | 29% | 43% | 31% | 98% | 10/14 | 24/36 | +72 | 0.65 |
| P8 | Pyre Eight (control) | 8 | 60 | 40% | 28% | 35% | 99% | 10.3/17 | 21/33 | +63 | 0.64 |
| AS6 | Assayer Six | 6 | 77 | 27% | 47% | 29% | 96% | 12.7/23 | 30/46 | +69 | 0.63 |
| YE5 | Ember Five, one of each in the centre | 5 | 38 | 53% | 21% | 32% | 90% | 6/8 | 17/22 | +66 | 0.63 |
| XP5 | Pale Little Pyre, one of each in the centre | 5 | 37 | 49% | 30% | 22% | 95% | 3.3/9 | 15/22 | +73 | 0.63 |
| XP8 | Pyre Eight, one of each in the centre | 8 | 48 | 38% | 27% | 38% | 99% | 8.8/13 | 15/25 | +62 | 0.63 |
| XT6 | Two-Foal Six with a Wrangler, one of each in the centre | 6 | 39 | 49% | 33% | 21% | 94% | 5/10 | 16/24 | +61 | 0.62 |
| DR5 | Pale Pyre with a Drover | 5 | 10 | 30% | 60% | 10% | 91% | 1/2 | 5/6 | +81 | 0.62 |
| HD7 | Two-Foal Seven with both Herders | 7 | 34 | 38% | 41% | 21% | 97% | 7.5/11 | 12/20 | +43 | 0.62 |
| LP5 | Little Pyre (control) | 5 | 7 | 43% | 14% | 43% | 94% | 1.3/2 | 2/3 | +72 | 0.62 |
| CD7 | Two-Foal Seven with a Cutpurse | 7 | 2 | 0% | 50% | 50% | 93% | 1/1 | 0/0 | +72 | 0.61 |
| P7 | Pyre Seven (control) | 7 | 58 | 26% | 31% | 43% | 100% | 9/14 | 19/34 | +59 | 0.61 |
| YE7 | Ember Seven, one of each in the centre | 7 | 31 | 29% | 55% | 16% | 88% | 2/6 | 14/18 | +76 | 0.61 |
| SH7 | Two-Foal Seven with a Show Pony | 7 | 6 | 33% | 67% | 0% | 90% | 1/2 | 2/2 | +78 | 0.61 |
| YE6 | Ember Six, one of each in the centre | 6 | 44 | 50% | 18% | 34% | 91% | 7.3/10 | 17/25 | +64 | 0.60 |
| SP7 | Two-Foal Seven with a Spooker | 7 | 8 | 0% | 63% | 38% | 91% | 1.3/3 | 2/3 | +42 | 0.60 |
| BL6 | Assayer Six with a Blinkered Sage | 6 | 60 | 23% | 52% | 27% | 89% | 4.5/17 | 24/35 | +64 | 0.60 |
| CA7 | Stoked Seven with the One Night swappers | 7 | 2 | 0% | 100% | 0% | 90% | 0/1 | 0/0 | +54 | 0.59 |
| CA8 | Stoked Eight with the One Night swappers | 8 | 14 | 57% | 29% | 14% | 91% | 2.3/3 | 5/8 | +51 | 0.59 |
| XD5 | Two-Foal Pale Pyre, one of each in the centre | 5 | 51 | 53% | 27% | 20% | 89% | 8/14 | 20/31 | +68 | 0.58 |
| TD6 | Two-Foal Six with a Wrangler | 6 | 34 | 53% | 21% | 24% | 90% | 4/9 | 11/19 | +55 | 0.57 |
| BL7 | Two-Foal Seven with a Blinkered Sage | 7 | 42 | 50% | 31% | 19% | 94% | 11.5/15 | 10/21 | +45 | 0.56 |
| XP7 | Pyre Seven, one of each in the centre | 7 | 39 | 56% | 15% | 28% | 81% | 6/10 | 16/23 | +75 | 0.55 |
| PY6 | Pyre Six (control) | 6 | 59 | 24% | 56% | 20% | 80% | 9.7/21 | 24/35 | +66 | 0.53 |

## Cards

Shift: how many points each team's win share moves when the card is dealt to a player instead of lying in the centre (same roster). Holder: points by which the player dealt it wins more or less often than an average seat. Both with one standard error; under two standard errors is noise.

| card | team | in rosters | of them balanced | dealt / centre | Centaur | Werewolf | Pyre | +- | holder | +- |
|---|---|---|---|---|---|---|---|---|---|---|
| Cutpurse | centaur | 3 | 1 | 13 / 5 | -12 | -6 | +18 | 31 | +17 | 13 |
| Drover | centaur | 1 | 1 | 2 / 8 | +25 | -12 | -12 | 37 | +12 | 34 |
| Echo | centaur | 3 | 3 | 83 / 39 | -9 | -8 | +13 | 9 | +10 | 5 |
| Foal | centaur | 26 | 22 | 763 / 214 | -3 | 0 | +3 | 4 | -1 | 2 |
| Herder | centaur | 1 | 1 | 13 / 21 | +13 | -17 | +4 | 17 | +9 | 13 |
| Ostler | centaur | 5 | 4 | 85 / 39 | +16 | -10 | -3 | 9 | +6 | 5 |
| Pickpocket | centaur | 4 | 3 | 116 / 42 | +0 | +7 | -7 | 10 | -6 | 4 |
| Rustler | centaur | 23 | 21 | 635 / 324 | +5 | -3 | -4 | 3 | +3 | 2 |
| Sage | centaur | 26 | 22 | 672 / 305 | +8 | -3 | -4 | 3 | +1 | 2 |
| Sentry | centaur | 9 | 8 | 285 / 84 | +19 | -8 | -11 | 6 | +5 | 3 |
| Wrangler | centaur | 4 | 3 | 70 / 19 | +8 | +13 | -30 | 13 | +11 | 6 |
| Ember-Carrier | pyre | 7 | 7 | 211 / 107 | -10 | +3 | +5 | 6 | -2 | 3 |
| Lure | pyre | 24 | 21 | 657 / 304 | 0 | -8 | +9 | 3 | -7 | 2 |
| Phoenix | pyre | 26 | 22 | 675 / 302 | -10 | +3 | +8 | 3 | -8 | 2 |
| Hollow Sage | werewolf | 5 | 3 | 100 / 26 | +4 | -15 | +9 | 11 | -8 | 5 |
| Moonsage | werewolf | 5 | 4 | 172 / 59 | -4 | -8 | +12 | 7 | +10 | 4 |
| Pale Foal | werewolf | 9 | 9 | 229 / 143 | -2 | +8 | -4 | 5 | -2 | 3 |
| Spooker | werewolf | 1 | 1 | 8 / 0 | - | - | - | - | +38 | 17 |
| Stray Herder | werewolf | 1 | 1 | 23 / 11 | -24 | +21 | +4 | 17 | +10 | 10 |
| Werewolf | werewolf | 26 | 22 | 772 / 205 | -6 | +14 | -6 | 4 | +4 | 2 |
| Assayer (extended) | centaur | 2 | 2 | 86 / 51 | +13 | -16 | +1 | 8 | -8 | 5 |
| Show Pony (extended) | centaur | 1 | 0 | 4 / 2 | +50 | -50 | +0 | 41 | +12 | 24 |
| Stoker (extended) | pyre | 2 | 1 | 16 / 0 | - | - | - | - | -16 | 12 |
| Blinkered Sage (extended) | werewolf | 2 | 2 | 75 / 27 | -14 | +15 | +0 | 11 | +9 | 6 |

Primary cards in no roster played: Hush, Kindler, Mirage.

## One-card changes

| change | from | to | Centaur | Werewolf | Pyre | games |
|---|---|---|---|---|---|---|
| Foal -> Sentry | DF5 | PF5 | +12 | +2 | -12 | 74 / 45 |
| Foal -> Ember-Carrier | DF5 | YE5 | +24 | -19 | +2 | 74 / 38 |
| Foal -> Sentry | DF5 | XP5 | +20 | -11 | -8 | 74 / 37 |
| Foal -> Drover | DF5 | DR5 | +2 | +19 | -20 | 74 / 10 |
| Sentry -> Ember-Carrier | PF5 | YE5 | +13 | -21 | +14 | 45 / 38 |
| Sentry -> Drover | PF5 | DR5 | -10 | +18 | -8 | 45 / 10 |
| Pale Foal -> Werewolf | PF5 | LP5 | +3 | -28 | +25 | 45 / 7 |
| Sentry -> Foal | PF5 | XD5 | +13 | -15 | +2 | 45 / 51 |
| Ostler -> Show Pony | TS7 | SH7 | +4 | +24 | -31 | 58 / 6 |
| Moonsage -> Spooker | TS7 | SP7 | -29 | +19 | +6 | 58 / 8 |
| Moonsage -> Blinkered Sage | TS7 | BL7 | +21 | -12 | -12 | 58 / 42 |
| Moonsage -> Blinkered Sage | AS6 | BL6 | -4 | +5 | -2 | 77 / 60 |
| Assayer -> Pickpocket | AS6 | PY6 | -4 | +9 | -8 | 77 / 59 |
| Ember-Carrier -> Sentry | YE5 | XP5 | -4 | +9 | -10 | 38 / 37 |
| Ember-Carrier -> Drover | YE5 | DR5 | -23 | +39 | -22 | 38 / 10 |
| Ember-Carrier -> Foal | YE5 | XD5 | +0 | +6 | -12 | 38 / 51 |
| Sentry -> Drover | XP5 | DR5 | -19 | +30 | -12 | 37 / 10 |
| Pale Foal -> Werewolf | XP5 | LP5 | -6 | -15 | +21 | 37 / 7 |
| Sentry -> Foal | XP5 | XD5 | +4 | -2 | -2 | 37 / 51 |
| Drover -> Foal | DR5 | XD5 | +23 | -33 | +10 | 10 / 51 |
| Pickpocket -> Moonsage | P7 | YE7 | +3 | +24 | -27 | 58 / 31 |
| Moonsage -> Pickpocket | YE7 | XP7 | +27 | -39 | +12 | 31 / 39 |
| Spooker -> Blinkered Sage | SP7 | BL7 | +50 | -32 | -18 | 8 / 42 |
