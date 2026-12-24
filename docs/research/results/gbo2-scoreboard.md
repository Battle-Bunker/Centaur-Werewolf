# Balance scoreboard, 2026-12-24T20:12Z (epoch gym-3)

1097 valid games (41 invalid) of 26 rosters, 0 in the last hour, about 639M seat tokens. Overall: Centaurs 37%, Werewolves 37%, Pyre 27% of the games of decks that hold them; replays of the same night ended differently 56% of the time (303 replays).
Seats: claude-sonnet-5-6 2186, claude-opus-5-6 2357, claude-haiku-5-5 2371.

## Rosters

Best first. Good = P(balanced) x follows. Follows: skewed games that the favoured team won, which takes both an open night and a skilful win. Sway: points by which a team wins more often with all the strong players than against them, pulled to the average while games are few (details and intervals: sim/balance/skill.ts). P(balanced) and flips are pulled to the average roster as strongly as the ledger asks (sim/balance/prior.ts), so rows differ less than their raw shares.

| roster | name | seats | games | Centaur | Werewolf | Pyre | P(balanced) | flips | follows | sway | good |
|---|---|---|---|---|---|---|---|---|---|---|---|
| PF5 | Pale Little Pyre | 5 | 60 | 43% | 37% | 18% | 98% | 7.3/19 | 27/36 | +73 | 0.68 |
| YE5 | Ember Five, one of each in the centre | 5 | 38 | 53% | 21% | 32% | 95% | 6/8 | 17/22 | +67 | 0.66 |
| DF5 | Two-Foal Pale Pyre | 5 | 76 | 28% | 41% | 30% | 99% | 12.7/23 | 29/43 | +71 | 0.66 |
| TS7 | Two-Foal Seven with an Ostler | 7 | 60 | 32% | 42% | 30% | 99% | 11/15 | 25/37 | +74 | 0.66 |
| CA8 | Stoked Eight with the One Night swappers | 8 | 41 | 39% | 41% | 22% | 98% | 5.3/9 | 15/22 | +72 | 0.65 |
| XP5 | Pale Little Pyre, one of each in the centre | 5 | 37 | 49% | 30% | 22% | 97% | 3.3/9 | 15/22 | +73 | 0.64 |
| YE6 | Ember Six, one of each in the centre | 6 | 60 | 43% | 20% | 38% | 99% | 10.3/14 | 22/34 | +63 | 0.64 |
| AS6 | Assayer Six | 6 | 78 | 28% | 46% | 28% | 98% | 12.7/24 | 30/46 | +70 | 0.64 |
| YE7 | Ember Seven, one of each in the centre | 7 | 31 | 29% | 55% | 16% | 92% | 2/6 | 14/18 | +77 | 0.64 |
| DR5 | Pale Pyre with a Drover | 5 | 10 | 30% | 60% | 10% | 94% | 1/2 | 5/6 | +82 | 0.64 |
| XT6 | Two-Foal Six with a Wrangler, one of each in the centre | 6 | 39 | 49% | 33% | 21% | 97% | 5/10 | 16/24 | +61 | 0.64 |
| P8 | Pyre Eight (control) | 8 | 61 | 39% | 30% | 34% | 99% | 11.3/18 | 21/34 | +61 | 0.63 |
| LP5 | Little Pyre (control) | 5 | 7 | 43% | 14% | 43% | 96% | 1.3/2 | 2/3 | +73 | 0.63 |
| SH7 | Two-Foal Seven with a Show Pony | 7 | 6 | 33% | 67% | 0% | 94% | 1/2 | 2/2 | +79 | 0.63 |
| XP8 | Pyre Eight, one of each in the centre | 8 | 48 | 38% | 27% | 38% | 99% | 8.8/13 | 15/25 | +62 | 0.63 |
| CD7 | Two-Foal Seven with a Cutpurse | 7 | 2 | 0% | 50% | 50% | 96% | 1/1 | 0/0 | +73 | 0.63 |
| BL6 | Assayer Six with a Blinkered Sage | 6 | 60 | 23% | 52% | 27% | 94% | 4.5/17 | 24/35 | +64 | 0.63 |
| SP7 | Two-Foal Seven with a Spooker | 7 | 8 | 0% | 63% | 38% | 95% | 1.3/3 | 2/3 | +42 | 0.62 |
| CA7 | Stoked Seven with the One Night swappers | 7 | 2 | 0% | 100% | 0% | 95% | 0/1 | 0/0 | +55 | 0.62 |
| HD7 | Two-Foal Seven with both Herders | 7 | 61 | 39% | 38% | 23% | 99% | 10.5/18 | 22/37 | +58 | 0.62 |
| XP7 | Pyre Seven, one of each in the centre | 7 | 39 | 56% | 15% | 28% | 91% | 6/10 | 16/23 | +77 | 0.61 |
| XD5 | Two-Foal Pale Pyre, one of each in the centre | 5 | 51 | 53% | 27% | 20% | 94% | 8/14 | 20/31 | +68 | 0.61 |
| P7 | Pyre Seven (control) | 7 | 60 | 25% | 32% | 43% | 100% | 10/15 | 19/34 | +62 | 0.61 |
| TD6 | Two-Foal Six with a Wrangler | 6 | 60 | 45% | 32% | 22% | 98% | 7/14 | 19/36 | +49 | 0.58 |
| PY6 | Pyre Six (control) | 6 | 60 | 23% | 57% | 20% | 85% | 9.7/21 | 25/36 | +68 | 0.57 |
| BL7 | Two-Foal Seven with a Blinkered Sage | 7 | 42 | 50% | 31% | 19% | 95% | 11.5/15 | 10/21 | +46 | 0.57 |

## Cards

Shift: how many points each team's win share moves when the card is dealt to a player instead of lying in the centre (same roster). Holder: points by which the player dealt it wins more or less often than an average seat. Both with one standard error; under two standard errors is noise.

| card | team | in rosters | of them balanced | dealt / centre | Centaur | Werewolf | Pyre | +- | holder | +- |
|---|---|---|---|---|---|---|---|---|---|---|
| Assayer | centaur | 2 | 2 | 87 / 51 | +14 | -17 | +0 | 8 | -7 | 5 |
| Cutpurse | centaur | 3 | 1 | 35 / 10 | +2 | -26 | +27 | 19 | +7 | 8 |
| Drover | centaur | 1 | 1 | 2 / 8 | +25 | -12 | -12 | 37 | +12 | 34 |
| Echo | centaur | 3 | 3 | 104 / 46 | -7 | -6 | +10 | 8 | +7 | 5 |
| Foal | centaur | 26 | 22 | 859 / 238 | -4 | -1 | +4 | 4 | 0 | 2 |
| Herder | centaur | 1 | 1 | 29 / 32 | +10 | -13 | +2 | 12 | +7 | 9 |
| Ostler | centaur | 5 | 4 | 106 / 47 | +15 | -12 | -3 | 8 | +5 | 5 |
| Pickpocket | centaur | 4 | 3 | 118 / 43 | +1 | +6 | -6 | 10 | -7 | 4 |
| Rustler | centaur | 23 | 21 | 709 / 343 | +5 | -3 | -5 | 3 | +3 | 2 |
| Sage | centaur | 26 | 22 | 767 / 330 | +8 | -2 | -5 | 3 | +1 | 2 |
| Sentry | centaur | 9 | 8 | 310 / 93 | +19 | -8 | -12 | 6 | +5 | 3 |
| Wrangler | centaur | 4 | 3 | 105 / 37 | -4 | +13 | -12 | 9 | +4 | 5 |
| Ember-Carrier | pyre | 7 | 7 | 226 / 111 | -8 | +2 | +5 | 6 | -1 | 3 |
| Lure | pyre | 24 | 21 | 723 / 331 | -2 | -8 | +11 | 3 | -7 | 2 |
| Phoenix | pyre | 26 | 22 | 749 / 348 | -10 | +5 | +6 | 3 | -8 | 2 |
| Hollow Sage | werewolf | 5 | 3 | 119 / 35 | +10 | -18 | +7 | 9 | -5 | 4 |
| Moonsage | werewolf | 5 | 4 | 175 / 60 | -4 | -7 | +12 | 7 | +10 | 4 |
| Pale Foal | werewolf | 9 | 9 | 260 / 171 | -3 | +12 | -6 | 5 | 0 | 3 |
| Spooker | werewolf | 1 | 1 | 8 / 0 | - | - | - | - | +38 | 17 |
| Stray Herder | werewolf | 1 | 1 | 39 / 22 | -2 | +2 | +0 | 13 | +1 | 8 |
| Werewolf | werewolf | 26 | 22 | 859 / 238 | -6 | +11 | -4 | 4 | +4 | 1 |
| Show Pony (extended) | centaur | 1 | 0 | 4 / 2 | +50 | -50 | +0 | 41 | +12 | 24 |
| Stoker (extended) | pyre | 2 | 1 | 43 / 0 | - | - | - | - | +0 | 7 |
| Blinkered Sage (extended) | werewolf | 2 | 2 | 75 / 27 | -14 | +15 | +0 | 11 | +9 | 6 |

Primary cards in no roster played: Hush, Kindler, Mirage.

## One-card changes

| change | from | to | Centaur | Werewolf | Pyre | games |
|---|---|---|---|---|---|---|
| Sentry -> Ember-Carrier | PF5 | YE5 | +9 | -16 | +13 | 60 / 38 |
| Sentry -> Foal | PF5 | DF5 | -16 | +4 | +12 | 60 / 76 |
| Sentry -> Drover | PF5 | DR5 | -13 | +23 | -8 | 60 / 10 |
| Pale Foal -> Werewolf | PF5 | LP5 | 0 | -22 | +25 | 60 / 7 |
| Sentry -> Foal | PF5 | XD5 | +10 | -9 | +1 | 60 / 51 |
| Ember-Carrier -> Foal | YE5 | DF5 | -25 | +20 | -1 | 38 / 76 |
| Ember-Carrier -> Sentry | YE5 | XP5 | -4 | +9 | -10 | 38 / 37 |
| Ember-Carrier -> Drover | YE5 | DR5 | -23 | +39 | -22 | 38 / 10 |
| Ember-Carrier -> Foal | YE5 | XD5 | +0 | +6 | -12 | 38 / 51 |
| Foal -> Sentry | DF5 | XP5 | +21 | -11 | -9 | 76 / 37 |
| Foal -> Drover | DF5 | DR5 | +2 | +19 | -20 | 76 / 10 |
| Ostler -> Show Pony | TS7 | SH7 | +2 | +25 | -30 | 60 / 6 |
| Moonsage -> Spooker | TS7 | SP7 | -32 | +21 | +8 | 60 / 8 |
| Moonsage -> Blinkered Sage | TS7 | BL7 | +18 | -11 | -11 | 60 / 42 |
| Sentry -> Drover | XP5 | DR5 | -19 | +30 | -12 | 37 / 10 |
| Pale Foal -> Werewolf | XP5 | LP5 | -6 | -15 | +21 | 37 / 7 |
| Sentry -> Foal | XP5 | XD5 | +4 | -2 | -2 | 37 / 51 |
| Moonsage -> Blinkered Sage | AS6 | BL6 | -5 | +6 | -2 | 78 / 60 |
| Assayer -> Pickpocket | AS6 | PY6 | -5 | +11 | -8 | 78 / 60 |
| Moonsage -> Pickpocket | YE7 | XP7 | +27 | -39 | +12 | 31 / 39 |
| Moonsage -> Pickpocket | YE7 | P7 | -4 | -23 | +27 | 31 / 60 |
| Drover -> Foal | DR5 | XD5 | +23 | -33 | +10 | 10 / 51 |
| Spooker -> Blinkered Sage | SP7 | BL7 | +50 | -32 | -18 | 8 / 42 |
