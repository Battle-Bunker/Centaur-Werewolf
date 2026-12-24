# How far skill decides

A good roster is balanced, its nights can end more than one way, and **the cleverer side wins more often**. The first two
alone would also describe a coin toss. This page is about the third.

Skill is the model in the seat: Opus, Sonnet or Haiku. It is not a perfect stand-in for a clever person, but it can be dealt
out at will, which people's skill cannot.

## The number: sway

**Sway** is how many points more often a team wins when it has all the strong players than when its opponents have them, on
average over the roster's teams. 0: it does not matter who is cleverer. 100: the cleverer side always wins.

```sh
npx tsx sim/balance/skill.ts            # the report; --pair opus,sonnet for another contrast; --epoch gym-2 for old games
```


## The plainest number: follows

**Follows** is how often the favoured team wins a skewed game (below). If every team wins the same night when it has the clever
players, that night was open *and* skill took it, which is both halves of what Chris asked for in one count, without a model. A
night settled by the deal, or by a coin, gives about one over the number of teams. The scoreboard's "good" is P(balanced) x
follows, and the scheduler uses the same. The first 69 skewed games of 24 December: 65%, against 36% if skill did not matter.

Sway comes from a fit and still reads high; trust follows and the counted table first.

## Two kinds of games

| | Models | Says |
| --- | --- | --- |
| **Mixed** | drawn for each seat | balance, flip rate, and a little about skill |
| **Skewed** | one team all on the strong model, everyone else on the weak one | how far skill can sway this very night |

A skewed night is played once per team, each team favoured in turn on the same deal and night. The teams are those **at the
end of the night**, after every swap, copy and bite. That works because gym nights are drawn, not chosen, so no model has
acted before dawn: `cli.ts next` starts the game, waits for dawn, reads the teams, then says which model plays which seat.
A player whose card was swapped may not know their team; they get the model of the team they are really on.

In a campaign file (`gym/campaigns/skill1.json` is a complete one):

```json
"models": ["opus", "sonnet", "haiku"],
"skew": { "every": 2, "pairs": [["opus", "haiku"], ["opus", "sonnet"]] }
```

`every`: each second night of a roster is a skewed one. `pairs`: strong and weak model, taken in turn by skewed night.
`blocks` (default 1): times round the teams per night. It needs `order: "explore"`.

## Reading the report

- **The fit** uses every game, so mixed ones help too; each roster is pulled towards the average while it has few games. It
  reads a few points high when there are under about 50 games in all: look at the counted skewed games beside it.
- **Do rosters differ?** Until chi-square is well above its degrees of freedom, the order of the rosters is mostly chance.
- **Changed or same.** How often a night ends differently when the strong team changes, against when it does not. The extra
  is skill; the rest is how the talk happened to go.
- **Finding the Werewolf team.** Centaur votes on it, by model. A game gives one result but several votes, so this shows a
  difference first. It is split by what the imposters hold: a **mirror**, which does exactly what a Centaur
  card of the deck does at night (Moonsage and Sage), the case in which skill might have nothing to go on; a **disguise**,
  which only looks like one (Pale Foal and Foal); or neither.

How exact it gets (simulated, three teams): the counted sway of one roster has a standard error of about 14 points after 24
skewed games and 11 after 48. That tells a sway of 20 from one of 60, not 30 from 40.

## What to be careful about

- **Haiku loses partly by blundering.** A Haiku Werewolf in the trial gave away what only the pack's census could have
  told it. Sway against Haiku therefore includes avoiding gross mistakes. The Opus and Sonnet pair is nearer to two competent
  players of different strength, so run both.
- **Haiku can go quiet.** In one trial game a Haiku seat had 12 chances to speak and passed every time.
- **Speed.** Haiku is not faster here: 7 of its 78 speaking turns took over 60 seconds, after which others may go first (Opus:
  1 of 36).
- **Skill can move the balance too.** A roster even between Haiku and Opus tables is not known to be even at an all-Opus one.

## What is known

From 1,146 games of 23 December (old talk, where everyone wrote at once, so a lead only):

- All-Opus against all-Sonnet: sway 24 points (90% interval 18 to 29).
- The rosters cannot be told apart in it (chi-square 51 on 61 degrees of freedom).
- Centaurs vote for the Werewolf team 63% of the time on Opus, 52% on Sonnet, 32% at random.
- Mirrors have not been seen to blunt skill. Opus finds the Werewolf team more often than Sonnet by 12 +- 3 points with a
  mirror among the imposters (485 games), 5 +- 4 with only a disguise (227), 10 +- 3 with neither (372). These are different
  decks, so it is a lead. The clean tests are one-card swaps: AS6 against AM6 (Moonsage for Hush) and PF5 against LP5
  (Pale Foal for a second Werewolf).
