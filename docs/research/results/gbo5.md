# Campaign gbo5, 30 December 2026 (final, 14:03 UTC)

> 388 games on the new, more human tables (epoch gym-4). Do not pool with earlier campaigns. The whole weekly run (gbo3, gbo4, gbo5): 895 games.

What the tables are: [PLAYERS.md](../../gym/PLAYERS.md). Why each step was taken: [JOURNAL.md](../../balance/JOURNAL.md).

## Findings

1. **A longer talk clock makes better games, and this held up on fresh games.** The clock was drawn by chance for each night. Marks by blind readers over 343 games: 7 minutes
   beat 5 by 0.88 (give or take 0.20) and 10 beat 5 by 1.11 (0.22). The first 158 games gave the idea; the bar for the other 185 was set beforehand at 0.5, and they gave 0.80 (0.24).
   Late, earned Centaur wins: 7 of 117 games at 5 minutes, 32 of 226 above it. It is the largest effect of anything a host can set. People may need another time than AI players.
2. **No deck has been shown to be more interesting than another**, on the old tables or the new. Two ideas with a forecast written down first were refuted: a night where a
   small team has a partner (forecast +0.8, found -0.27), and three Pyre cards instead of two (forecast +0.4, found -0.48).
3. **The new tables are not shown to be better or worse** than the old ones: 42 blind pairs, +0.12, give or take 0.36. They cost less per game and the talk reads more like people.
4. **Weaker players make duller games.** Haiku seats cost marks on both kinds of table.
5. **The balance of a deck depends on who plays it.** Assayer Six leans to the Werewolves on both kinds of table (46% before, 57% here) and here the Pyre won 2 of 35 games, against 28% before.
   Pyre Six was at 57% and is at 40% here, which is just in range. Pyre Seven now gives the Pyre half the games, and so do the three-Pyre decks at five and seven seats. Two-Foal Six (DF6) stays in
   range on both. At six seats it is the only deck to do so over 30 games on each.

**Set aside.** Three games counted as valid have a player who fell silent and missed the vote: gbo5-P7-d11-r1-3-34 (a Haiku Werewolf who never spoke), gbo5-WP6-d5-r1-3-18 and
gbo5-IN6-d14-r1-3-42. Read them as void; no finding changes without them. `record` should void such games itself.

## Decks

Shares are Centaur / Werewolf / Pyre. "In range" is the chance that every team lies between its share of the players and an even share, give or take 8 points.
"Follows" is how many skewed games the favoured team won.

| deck | seats | games | shares | in range | follows |
|---|---|---|---|---|---|
| DF6 Two-Foal Six | 6 | 36 | 42% / 31% / 28% | 81% | 7/18 |
| PY6 Pyre Six (control) | 6 | 44 | 39% / 41% / 20% | 55% | 17/24 |
| TD6 Two-Foal Six with a Wrangler | 6 | 26 | 38% / 42% high / 19% | 49% | 7/12 |
| HD7 Two-Foal Seven with both Herders | 7 | 23 | 30% / 39% / 30% | 48% | 4/10 |
| IN5 Five Thieves' Fire | 5 | 56 | 29% / 13% / 50% high | 46% | 13/26 |
| DF5 Two-Foal Pale Pyre | 5 | 55 | 25% / 40% / 33% | 45% | 12/26 |
| AF6 Assayer Six with a second Foal for the Moonsage | 6 | 4 | 50% / 50% high / 0% low | 42% | 1/2 |
| WP6 Pyre Seven at six seats | 6 | 10 | 30% / 40% / 30% | 38% | 2/4 |
| P8 Pyre Eight (control) | 8 | 6 | 0% low / 50% high / 50% high | 26% | 0/0 |
| IN7 Seven Thieves' Fire | 7 | 26 | 15% low / 35% / 50% high | 23% | 5/11 |
| P7 Pyre Seven (control) | 7 | 26 | 15% low / 38% / 50% high | 21% | 4/14 |
| IN6 Six Thieves' Fire | 6 | 31 | 13% low / 55% high / 32% | 7% | 5/12 |
| AS6 Assayer Six | 6 | 35 | 34% / 57% high / 6% low | 6% | 9/18 |

Under 20 games a row is only a lead.

## Next run, first

0. Before anything else: one worker, one batch with players of type `seat`, whose only tool is Bash ([WORKER.md](../../gym/WORKER.md)). On 30 December a player in gbo5-WP6-d5-r1-3-18 seems to have
   called the live app's chat tool. The connector held no room grant, so it was almost certainly refused. gbo5-TD6-d15-r1-3-28 counts: its stray call came after the game had ended.
1. 7 against 10 minutes of talk, dropping 5. Does a table of people agree?
2. Six seats: DF6 against TD6 and AF6 on these tables, 60 games each. Is there a two-Pyre deck where the Pyre wins between 17% and 33%?
3. The authors' second round of players: does it raise marks? Seat the old and the new versions together.
4. The Day Mare ([pull request 150](https://github.com/Battle-Bunker/Centaur-Werewolf/pull/150)): is it used, and when? Up to 25 games of DM6.
5. Make `record` void a game in which a player missed the vote and hardly spoke, and give workers a random wait before their first `next`, so that they don't all get the same night.
6. Draw one or two things a host can change by chance in every campaign, as the clock was. It costs nothing and gave the clearest answer of the run.
