# What makes a game interesting

Written by the designer in the run of 30 December 2026, for Chris's words of that day (INTENT.md): a good roster is one that often makes an interesting game. Theory first, then who judges and
how far to trust them, then what they said and what held up when checked. Numbers come from 690 readings of 474 games, epoch gym-3, unless they are said to come
from the new tables (epoch gym-4, 116 games of campaign gbo5). Marks run from 1 to 10.

## In short

1. **AI readers can judge a game.** Two readers with different tastes put a pair of games in the same order 8 times in 10. It costs about 15,000 tokens a game, against 600,000 to play one.
2. **Most of the interest is made at the table, not by the deck.** Two replays of the same night are no more alike than two random games. Better players matter more than any card: a table of
   Haiku only would score 2.4 marks below one without any.
3. **No way of building a deck has yet been shown to raise interest.** On the old tables, nights that gave a small team a partner were marked about 1 higher, and we advised three Pyre cards. On the
   new tables, with a forecast written down first, neither held (343 games): partner +0.26 ± 0.24 against a forecast of +0.8, three-Pyre decks -0.27 ± 0.16. Choose the counts for balance.
   **Time to talk does.** The clock was drawn by chance on the new tables: over 343 games, 7 minutes are marked 0.9 ± 0.2 above 5, and 10 minutes 1.1 ± 0.2. A second set of 185 games, with the
   bar written down first, confirmed it (+0.80 ± 0.24). Very good games: 11% at 5 minutes, 35% above it (design-notes.md, 30 December, 12:44 and 13:22 UTC).
4. **A true look that has gone stale beats a true look**, perhaps: when the Werewolf card changed hands in the night, marks were 0.6 higher. Old tables only.
5. **Do not do what readers wish for without testing it.** They asked again and again for a Sentry, to test the thief's story. Games with a Sentry dealt were not better; if anything a little worse.

## Theory: ways a game can be good

Chris's list: skill matters; deceptions that succeed or nearly do; clever deductions and late gambits by the Centaurs. Added to it:

- **Suspense and surprise** ([Ely, Frankel and Kamenica 2015](https://www.wiwi.uni-bonn.de/kraehmer/Lehre/TopicsSS14/ElyEtAl-SurpriseSuspense.pdf)). Suspense is how much beliefs could move next, surprise
  how much they just did. Showing everything at once is the worst way to tell anything. For us: a night that hands the table its answer in the first message has spent everything.
- **Information that keeps changing.** Social deduction lives on who knows what, and on that changing ([an essay on Secret Hitler](https://medium.com/@tommygents/hidden-information-in-secret-hitler-f71d0251ee82)).
- **Depth of a lie.** A lie is worth watching when it is built from facts others can check, is checked, and costs its teller something.
- **Joined scraps.** The answer needs pieces held by different people, was reachable, and was not handed over.
- **Real dilemmas.** "Is this liar the Werewolf or the Phoenix?" is the game's own, and most good games turn on it.
- **Partners.** Two people who must cooperate without being seen to: coded messages, a partner denounced, a bargain nobody means to keep.
- **A fair loss, and a part for everyone.** The loser can name the moment it went wrong; no chair is only an audience.
- **Retellable, and different each time.** One sentence is enough to tell it, and the next game with the same deck tells another story.

## The readers

Four characters: a con artist (craft of the lies), a detective (reachable, earned deductions), a storyteller (arc, a turn, a retelling) and one who sits in every chair (fairness, a part for all).
Each reads six games of different decks whole, with everybody's cards known, ranks them, marks them, and says what made them so. They never learn the deck's name, the players' models or our opinion.
Brief, characters and the script that prepares a batch and collects the answers: `sim/balance/readers/`.

| test (36 games, 9 decks) | agreement of marks |
|---|---|
| two different characters | 0.67 to 0.82; the same pair in the same order 78 to 86% (chance 50%) |
| the same character again, in other company | 0.79 |
| the ending hidden | 0.68 with the same character's full reading |
| Sonnet instead of Opus as the con artist | 0.80 with Opus: **Sonnet readers are good enough** |

So one reader per game is enough to compare many games; use two or more when one game matters. Because the four characters agree so much, they are closer to one taste than to four.

**What this does not show.** Readers and players are the same family of model and may share blind spots. No person has yet marked these games. Longer talks score higher (0.47), and we cannot tell whether
long talk makes a game good or good games run long. So a deck must not be praised for long games. The clock experiment settles it in part: a longer clock *given* does raise the marks.

## What was checked

Ideas came from the first 186 games and were written down before 216 more were read by other readers (Sonnet), then 72 second replays. Each number is the change in marks, given the share of Haiku.

| idea | first 186 | next 216 | verdict |
|---|---|---|---|
| more Haiku seats (none to all) | -2.7 | -1.8 | holds |
| someone's team changed in the night | +0.8 | +0.5 | holds |
| a Sage was dealt | -0.5 | -0.5 | held; 0.0 in the 72 replays, so small at best |
| a Sentry was dealt | -0.8 | 0.0 | no gain; the wish of many readers is not borne out |
| a Lure was dealt | +0.8 | +0.2 | weak |
| Cutpurse, Ostler, Stoker, Wrangler | +1.0 | -0.5 | **failed** |
| decks TS7 and CA8 are better | +1.4, +1.5 | -1.1, +0.3 | **failed** for TS7, unproven for CA8 |

Found in the second set, so checked on the 72 replays (same kind of night, new talk):

| idea | first 186 | next 216 | 72 replays |
|---|---|---|---|
| the three teams are evenly mixed at dawn (per 0.1 of evenness) | +0.2 | +0.8 | +1.1 |
| two or more Pyre players at dawn | +0.5 | +0.9 | +1.0 |
| the Werewolf card changed hands | +0.8 | +0.6 | +0.6 (uncertain) |

(Evenness is 1 minus the sum of the squared team shares: 0.50 for 4-1-1, 0.67 for 2-2-2.)

- **Failed on the new tables** (see 3 above). On the old ones it was having a partner, not being Pyre: 3-2-1 and 3-1-2 nights are marked alike, about 1 mark above 3-1-1 and 4-1-1; with both small teams doubled about 0.4 more (design-notes.md, 11:07 UTC).
- **Decks can hardly be told apart by marks.** Over 34 decks they explain no more than chance, and a deck's marks in the first set say nothing about its marks in the second. PF5 and XD5 were dull both times.
- **Same night, other talk:** 0.01 between 72 pairs of replays (-0.23 to 0.23).

## Who wins the good games

| | mark | very good (8+) | dull (4 or less) |
|---|---|---|---|
| Centaurs won (195) | 5.7 | 18% | 28% |
| Werewolves won (188) | 6.1 | 20% | 18% |
| Pyre won (93) | 6.5 | 34% | 13% |

This is the gap to Chris's picture. A Centaur win is often a wolf caught early (71% of games settled early). When the Centaurs do win late by an earned deduction the mark is 7.5, but that is 55 of 582
full readings. "Brilliant" deduction was seen in 29 readings, "brilliant" deception in 113. Our players lie better than they reason.

## Stories the best games tell

The thief who hunts the one they robbed. The confession to a smaller crime. The Phoenix taken for a wolf, or the wolf for a Phoenix. The accomplice who denounces their partner. The bargain nobody means to keep.
The truth from a mouth nobody trusts. The bait claim that springs a liar.
The dull ones: a true look names the only wolf, others confirm it, and the wolf has no story; a wolf quotes a fact only wolves know; a Phoenix begs to be burned; one lone Centaur among liars.

## Using it

- **Measure** each deck by its share of very good games (8 or more) and dull ones (4 or less), always at a fixed mix of player models. Differences between decks are about half a mark, and one
  game varies by 1.6: it takes about 160 games on each side to see half a mark safely. Compare *kinds* of deck, pooled, not single decks.
- **Choose counts for balance.** Counts forecast to stay in the wide win range: 4-1-3 at five seats, 4-2-3 at six, 5-2-3 at seven, 5-3-3 at eight (three centre cards).
- **Expect more from the players than from the cards.** The three habits that kill most games are above; the thread on AI players can work on them.
- Next: have a person mark a dozen of the same games, to see whether these readers like what people like.
