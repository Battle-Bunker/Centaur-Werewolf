# Campaign gbo3, 30 December 2026 (interim, 11:15 UTC)

> The first weekly run. 413 games recorded, none set aside. Same talk as gbo2 (epoch gym-3) and no card changed, so the two runs are
> pooled: 1,500 games of 40 decks. Campaign gbo4 (three-Pyre decks) follows and will have its own results.

Why each step was taken: [JOURNAL.md](../../balance/JOURNAL.md). What counts as good: [INTENT.md](../../balance/INTENT.md) and
[INTERESTING.md](../../balance/INTERESTING.md).

## Findings

1. **Team counts decide a deck's balance; single cards hardly show.** Six-seat decks with 4 Centaur, 3 Werewolf and 2 Pyre cards lean
   to the Werewolves: PY6 57%, MF6 55%, BL6 52%, TS6 50%, AS6 46%. Those with 5-2-2 do not: DF6 35/35/30 over 91 games, TD6 45/32/22.
   `sim/balance/deals.ts` forecasts a deck from its counts. On decks it had not seen it was 8.3 points off on average, against 9.3
   for guessing the average deck and about 6 for chance alone, so use it to drop bad counts, not to choose between good ones.
2. **Skill still decides, and decks do not differ in it.** The favoured team won 572 of 868 skewed games (66%, against 35% by chance).
   Chi-square for a difference between decks: 31 on 33 degrees of freedom. This question is settled, so gbo4 skews one night in five.
3. **Win shares say little about interest.** Blind readers agree on which of two games is better (80%), yet the deck explains no more of
   their marks than chance does. The night's team counts do: a small team with a partner is worth about a mark.
4. **Brilliant deduction is rarer than brilliant deception**: 29 against 113 in 582 full readings. In 77% of games the front suspect at
   half-time is the one eliminated.

## Decks played in this run

Shares are Centaur / Werewolf / Pyre over all games of the epoch. "In range" is the chance that every team lies between its share of the
players and an even share, give or take 8 points. "Follows" is how many skewed games the favoured team won.

| deck | seats | games | shares | in range | follows |
|---|---|---|---|---|---|
| AF6 Assayer Six with a second Foal for the Moonsage | 6 | 22 | 59% / 14% low / 27% | 95% | 10/14 |
| WP6 Pyre Seven at six seats | 6 | 34 | 41% / 26% / 41% | 89% | 14/19 |
| DF6 Two-Foal Six | 6 | 91 | 35% / 35% / 30% | 85% | 35/59 |
| CD8 Two-Foal Eight with a Cutpurse | 8 | 22 | 45% / 32% / 23% | 78% | 7/12 |
| KE8 Pyre Eight with a Kindler | 8 | 3 | 33% / 0% low / 67% high | 75% | 1/1 |
| AW6 Assayer Six with a second Foal for a Werewolf | 6 | 16 | 31% / 38% / 31% | 67% | 4/8 |
| CD7 Two-Foal Seven with a Cutpurse | 7 | 2 | 0% low / 50% high / 50% high | 61% | 0/0 |
| WP7 Pyre Eight at seven seats | 7 | 11 | 36% / 45% high / 27% | 59% | 2/5 |
| AM6 Assayer Six with a Hush | 6 | 20 | 35% / 45% high / 20% | 57% | 10/12 |
| NH7 Seven of the overlooked | 7 | 3 | 33% / 67% high / 0% low | 57% | 0/0 |
| DF8 Two-Foal Eight | 8 | 12 | 42% / 50% high / 8% low | 57% | 4/7 |
| WP5 Kindled Assayer Six at five seats | 5 | 5 | 0% low / 40% / 60% high | 50% | 2/3 |
| KA6 Assayer Six with a Kindler for a Werewolf | 6 | 41 | 34% / 44% high / 27% | 44% | 17/24 |
| TS6 Pyre Six with an Ostler | 6 | 74 | 24% low / 50% high / 30% | 22% | 34/46 |
| MF6 Two-Foal Six with the Moonsage | 6 | 49 | 16% low / 55% high / 31% | 13% | 20/28 |

Under 20 games a row is only a lead.

## For Chris

Pyre Six and Assayer Six, the two six-seat decks built in, both lean to the Werewolves. Two-Foal Six (DF6) is the best-tested six-seat
deck in range. Changing a preset is Chris's decision.
