# Design notes

Newest first. Why decks play as they do, what was predicted, and how the prediction did.

## 30 December, 10:15 UTC: after team sizes, the choice of cards hardly shows

Tested on 953 games of epoch gym-3 (live talk), without the centre-rule decks, and again on the 1,146 of gym-2 (old talk) as a second, independent sample.
All errors count one night's replays as one night, not as separate games.

- **A deck's cards matter to balance through its team counts.** Rosters differ from the average by a true 8/5/4 points
  (Centaurs/Werewolves/Pyre). After subtracting what the team sizes at dawn predict, 4/0/0 is left, and 3/0/0 in gym-2. What is left does not
  repeat either: over the nine rosters played in both epochs, the leftovers correlate -0.3, -0.5 and -0.4. So "this card makes the deck lean" is, for AI
  players, nearly always chance or a team count in disguise.
- **No single card shows an effect**: all 21 cards dealt in 12 or more games sit within about 2 standard errors of 0, and the largest leftovers
  (Pickpocket -6 for the Centaurs, Stoker +9 for the Werewolves) did not come back as anything clear in gym-2.
- **A warning example**: nights with three swapping cards dealt went 13 points against the Centaurs (16 nights, 3 standard errors). In gym-2 the
  same nights went 17 points *for* them. With 60 groups compared, 3 standard errors happens. Ask the other epoch before believing a lead.
- **MF6 is not explained by its two disguises.** Its lean needs no Pale Foal: with the Moonsage and *no* Pale Foal dealt the Centaurs were as far below (-17, 6
  nights) as with both (-15, 9 nights). It has the same 4-3-2 counts as AS6; the rest is few nights.
- **What a player learns that does repeat: seeing a true Phoenix or Kindler.** When a Centaur saw one, the Centaurs did 9 points better and
  the Pyre 12 worse (72 nights); gym-2: 12 better, 15 worse (114 nights). Seeing a true Werewolf gave only +9 and +1. A named Pyre player is a vote the
  table can stop wasting; a named Werewolf is one more accusation among many. A look that a Lure or a brand falsified costs the Centaurs about 5 in both.
- **Which test is worth its games?** One more look at a player finds the Pyre on about a quarter of nights, so it moves a deck by about 3 points.
  Seeing that needs over 1,000 games. One-card swaps *within* a team are not worth queueing; swaps *between* teams are.

**Talk.** Measured per game: how late the final suspect took the lead for good, how often the lead changed, minds changed per seat, spread of the vote,
share of false role claims, share of quiet seats. None tells rosters apart (the roster explains 0 to 8% of the variation), so none belongs in
the scoreboard's order. What is steady: Centaurs claim falsely only about one time in ten (2 to 22% by deck), the vote settles about a third of the way in.

**The Hush (AM6).** Its 7 holders used the cut twice. They play as an ally who draws votes ("being voted out myself is a win for us"), which costs nobody a turn
but leaves the card's own power mostly unused in typed talk. No reason to change it on AI games alone: the cut is a video-call card.

**Rosters proposed, with the prediction registered before any game**

| roster | what it is | counts C-W-P | predicted C/W/P | refuted if, at 40 games |
|---|---|---|---|---|
| KC8 | CD8, Foal -> Kindler | 5-3-3 | 37/34/29 | Pyre under 18% or Centaurs over 49% |
| NH7 | Mirage, Hush, Kindler, Herder, Cutpurse at seven | 5-3-2, as TS7 | 36/38/26 | any team 15 or more off |
| NH8 | Mirage, Spooker, Drover, Kindler, Cutpurse at eight | 5-3-3, as P8 | 37/34/29 | any team 15 or more off |

NH7 and NH8 break the one-card rule on purpose: if only counts matter, a deck of quite other cards must play the same. If they hold, every overlooked
primary card has a home, and new homes can be made by counting instead of by playing. AM6 (40/40/20 after 15 games) should fall back towards 28/47/25.

