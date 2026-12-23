# Journal of balance runs

Newest first. Each entry: the questions, the decisions with their reasons, the answers, what comes next.

## Run 2: 23 December 2026, campaign gbo1 (epoch gym-2)

Budget: double a weekly limit, 10:00 to 14:00 UTC. The first run of this module.

**Questions**

1. Do two Pyre cards instead of three fix the Pyre lean at 7 and 8 seats? LE8, PY7, PY8, HO7 against P7 and P8. Yes if the
   Pyre falls under 45% with 16 or more games each.
2. Or does blinding one of three Pyre cards fix it (Firefly: FF7, FF8 against P7, P8)?
3. Are the six-seat decks still balanced now that wolf allies know the Werewolves (PY6, MP6)?
4. Which primary cards have no balanced home, and does a rework give them one?
5. Which forecasting principle beats "every deck is the average deck"?

**Decisions**

- 09:58: 8 workers, then 16. Queue: 42 rosters, 8 games each, then half the games follow the balance estimate.
- 10:30, 134 games: team shares are close to even (Centaur 37, Werewolf 40, Pyre 25), and P8 lost its Pyre lean. The
  problem is now dynamism: replays of one night end differently about 40% of the time, against 56% on 9 December. The
  winner repeats 86% of the time when both replays accuse the same seat most, and 24% when they do not. So rosters are
  now ranked by balance times flip rate, and the scheduler samples on both. Stopped: AS7 (Pyre 0 of 13), PY8, PF6.
- 10:32: new question. Do Centaurs win by counting, because every role has one copy? Two-copy decks DF5, DS5, DF8, DS8,
  DP8. Falsifier: they must beat PF5, LE8 and P8 by about 10 points of flip rate over 20 or more replays, and also beat
  NS5 and NS8, which only take the Sentry out (a dealt Sentry goes with fewer flips).
- 10:51, 289 games, 34 rosters, none invalid. Overall flip rate 45%. The Pyre is now too weak in many decks (22% overall,
  0 of 39 in AS7, PY8, EM8 and FF8, all stopped; so is PF6). Forecasters built on 9 December results do worst: the
  rules and the player models both changed. Every feature lead for flips has faded to chance, except that a night which
  makes both tables accuse the same seat fixes the winner. Next games: two-copy decks and controls to 16, the new Brander and Picket
  swaps (BR5, BR8, PK5, PK8) to 16, the eight leaders to 24.
- 10:52: one worker found that a seat had saved its turn to a shared temp file and read another seat's. The brief now
  forbids it. Checked 314 games: no answer names a player of another game, so no game was dropped.
- 10:54: at 6 to 8 seats a two-card Pyre is missing rather than weak: it won 31% of games where players held both a Phoenix
  and a Kindler, 11% otherwise. Test: the Stoker decks SM6, SM7, SM8, with the Stoker always dealt. Falsifier: Pyre under
  20% at 16 games each.
- 11:05: Chris asked that the Robber, Witch and Troublemaker equivalents have One Night's exact logic and join this
  search: Cutpurse, Ostler, Wrangler (and its twin the Horse Thief), all version 2. In gym nights they decline one time in
  three. One-card decks for each (CU, CD8; TO, TS, TD8, TM; TW, TD6, TP) and all three together (CA5, CA8). The blind swap
  Chris also wants kept is the Pickpocket, unchanged.
- 11:20, 515 games, none invalid, all 21 workers recording (about 480 games an hour). Overall flip rate 48%. The Stoker
  test splits: Pyre 32% in SM8 (19 games) and 29% in SM7 (17), but 13% in SM6 (16), which failed and is stopped. Of the
  two-copy decks the two-Foal ones lead (DF8 flips 8.3 of 10 replays, DF5 5 of 7) and go to 40 games for a verdict; two
  Sages at five seats (DS5) flipped 0 of 5 and stops, with DF7, KF5 and NS5.
- 11:17: over 34 one-card pairs no forecaster foresees which way a swap moves the shares (best 54-55% right). Only games
  settle a one-card swap, so the swap decks get 12 or more games each.
- 11:22: night steps can now use what earlier steps told (PR 92). This run's nights are random, so its games are
  unaffected and stay on the pin. But random nights do not aim, so they may understate the Lure, Brander, Ember-Carrier,
  Stoker, Glamour and Mirage. A later run should check the best decks with nights the players plan themselves.
- 11:38, 625 games. Two-Foal decks flip 64% of 27 replays against 43% of 51 for PF5, LE8 and P8: likely, not settled (gap
  21 points, standard error about 12). Next: combine two Foals with an always-dealt Stoker (SD8, SD7) or the Brander (BD8,
  BD5), 16 games each; DF8 and DF5 to 32; then GS8, KD8, MD8, UD8, which give unused primary cards a home in DF8. TW8, TW6
  and TP8 stop. ZD8 waits: its Spooker and Drover order changed in PR 93, after the pinned commit.
- 11:51, 789 games, none invalid. The One Night cards hold up: CA5 (all three swappers) is 26/42/32 over 19 games with 6.8
  of 10 replays flipping, better than its parent PF5 on flips; CD8, CA8 and TD6 also look balanced over 12 or 13. All go to
  20 to 28 games. The Cutpurse alone starves the Pyre at five seats (CU5, 8%). SM7 and SM8 slipped (Werewolves 56-59%) and
  stop: the Stoker without a second Foal does not fix the big tables.
- 12:05: a worker found first turns cut short in seats' tool output (they run to about 35,000 characters). Seats may read the
  rest from their turn file, and most do; one said it answered without its style. The brief now says so up front, from the
  next pin (not moved tonight). None of 6,031 votes was a random fallback: a vote answered in the wrong format uses the
  seat's last stated lean.
- Quota: the all-models meter read 38% at 11:03 UTC and 71% at 11:56. 448 games (2,964 seats) were recorded in between, so
  1% is about 13.6 games or 90 seats, and a full double week is about 1,350 games. Plan from 11:57: full speed to 12:20,
  half speed, then no new game once about 285 more are recorded (about 92%), so running games finish by about 96%.

## Run 1: 9 December 2026, campaigns c1 to c3 and the family census (epoch gym-1)

403 games of 8 rosters. PY6, MP6, LP5 and EM8 balanced; GP5, P7 and P8 leaned to the Pyre. Opus beat Sonnet by about
half a logit; no member of the player family could be told apart. See ../research/results/gym-run1.md and joint-g0.md.
Spreading replays over many draws settled no single draw; judge rosters, not draws.
