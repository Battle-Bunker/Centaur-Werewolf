# Journal of balance runs

Newest first. Each entry: the questions, the decisions with their reasons, the answers, what comes next.

## Run 4: 30 December 2026, campaign gbo3 (epoch gym-3), the first weekly run

Budget: the quota left this week. Last reading 33% used at 21:39 UTC on 29 December, passed on from another project; at about 7 games per
1% that is roughly 400 games with a tenth kept back. No new game after 13:15 UTC. No card or rule has changed since run 3, so its games
still count; the nights are new.

**Questions**

1. Is there a six-seat deck more even than Assayer Six (46% Werewolves) and Two-Foal Six with a Wrangler (45% Centaurs)? TS6, MF6, DF6.
   Yes if one keeps every team between 25% and 42% over 50 games.
2. Eight seats: do CD8 and DF8 hold up beside Pyre Eight, and does CA8 stay even at 70 games?
3. Homes for the three primary cards that no deck of run 3 held, each one card away from a known deck: Hush in AM6 (from AS6), Kindler in
   KE8 (from P8) and KF5 (from PF5), Mirage in MP6 (from PY6). A home is P(balanced) over 60% at 40 games, no team under 20% raw. A
   card that fails in all its decks goes to a role designer.
4. AM6 against AS6 is also the clean test whether a mirror of the Sage blunts skill: *follows* with the Hush against 65% with the Moonsage.
5. Seven seats: CD7 and CA7, only as leads, since P7 and TS7 are good.

**Decisions**
- 09:01: 32 games, all clean. Workers went from 8 to 16 (about 120 games an hour), which should use up the week's rest by the cutoff.
- 09:48, 139 games, none invalid. **At six seats the lean follows the number of Werewolf-team cards in the nine**, over runs 3 and 4,
  Centaurs/Werewolves/Pyre: three such cards PY6 23/57/20, MF6 8/55/35, TS6 21/52/29, BL6 23/52/27, AS6 28/46/28; two, TD6 45/32/22.
  Team sizes do not explain it all: 3-2-1 at dawn goes 22/59/19 with three (77 games), 45/40/15 with two (20).
- 09:48: MF6 dropped: the Centaurs won 3 of 34. In the game read (gbo3-MF6-d4-r3-o3-8) both looks in play were worthless: the Foal
  that was read might be the Pale Foal, the Sage's claim was matched by the Moonsage's. Three Centaurs reasoned well and still
  got only a 3-3 tie. With the Pale Foal *and* the Moonsage in one small deck nothing the Centaurs learn can be believed.
  Refuted if another small deck with both is even.
- 09:48: two new decks between the camps, each one card from AS6: AF6 (Moonsage -> second Foal) and AW6 (a Werewolf -> second Foal).
  Predicted: Werewolves 32 to 42% in both. Outside 25 to 45% refutes it. TS6 is no improvement on AS6.
- 10:06, from Chris: the run is a continuous process, with no stopping point but the end of the quota, and it should also reason about roster design,
  the process and what to measure. So the 13:15 cutoff became 13:45 (only to keep out of the new week), 8 more workers make 24, and a designer
  works beside the games ([DESIGNER.md](DESIGNER.md)).
- 10:10, **Process.** New `deals.ts` forecasts a deck from its make-up (Centaur-Werewolf-Pyre cards), from 913 games. It explains the six-seat problem:
  PY6, AS6, TS6, BL6, MF6 and AM6 are all 4-3-2, forecast 28/49/24 with 19% lopsided deals. The most even six-seat make-up is 4-2-3 (29/40/32, 5%),
  which nobody has played under the usual rules; then 5-2-2 (34/40/25, none), which DF6 is: 29/34/37 after 35 games. At seven seats it is 5-2-3, which P7 is.
- 10:10: KA6, 4-2-3, queued first: AS6 with one Werewolf changed to a Kindler. It is also the Kindler's home. Predicted 29/40/32; refuted if the Werewolves
  stay over 46% at 50 games. DF6 goes on to 80 games.
- 10:10, **Process.** New `suspense.ts` asks whether the talk's second half matters. In 77% of 1,293 games the front suspect at half-time is the one
  eliminated. Rosters differ no more than chance in it (F 1.2), so it is a trait of the talk, not of decks. What the 23% have in common is the question.
- 10:15, from the designer ([design-notes.md](design-notes.md)): with the team sizes taken out, rosters hardly differ any more, so a one-card swap inside a team shows
  nothing in under about 1,000 games. Hence off the queue: TS6, MF6, AM6, DF8, MP6, CD7, CA7. My 09:48 explanation of MF6 (two disguises) is
  probably wrong: with the Moonsage and no Pale Foal dealt it went as badly. It is a 4-3-2 deck like the rest.
- 10:15 to 10:35, new questions, with the predictions in the roster files: does one deck serve two table sizes, with a fourth card in the centre (WP5, WP6, WP7;
  the gym had never played four, and most of the games people played on 23 December did)? Do overlooked cards play as evenly as familiar ones when the counts are right
  (NH7, NH8, KC8, KE8)?
- 10:35, 329 games, none invalid, 24 workers. **Question 1: yes.** DF6 (5-2-2) stands at 31/39/29 over 79 games, inside the 25 to 42% asked for. The three
  5-2-2 decks together: 37/36/26 over 139 games, forecast 34/40/25.
- 10:39, 341 games, from Chris (INTENT, "What a good roster is now"): the even split is no longer the aim. Balance is a relaxed range from a team's share of the players to an
  even share, and good rosters are those that often make interesting games, judged also by reading them. `report.ts` and the scheduler now use the range. By it
  the 4-3-2 decks still fall out (Werewolves 46 to 57% with two or three players of six), and decks that were called Centaur-heavy are fine: TD6 45/32/22, AF6, P8, PF5.
  My bar for question 1 (25 to 42% each) is void; DF6 is inside the new range too.
- 10:41, **quota**: perhaps 75 to 85% of the week is gone, and what is left buys more by reading games and building better players than by playing more with today's. Workers cut from 24 to 6;
  they spread over 10 decks at 25 games each, for variety to read. The designer builds the reading panel, a new thread ("Make AI werewolf games feel human") the players.
- 10:57, **quota**, Chris's reading: 68% at 10:56 UTC with 392 games of this run recorded. It was 33% at 21:39 UTC the day before, so at least 11 games per 1% (double usage). My guess of
  75 to 85% was wrong because memory gives the figure of a normal week. 32% left: 12 workers now, 24 again once the new tables are ready.
- 10:58, the readers work ([INTERESTING.md](INTERESTING.md)): 690 blind readings of 474 games. Marks agree between readers (order of a pair 80%), but a deck explains no more of them than chance.
  Evenly mixed teams, a second Pyre player and a Werewolf card that changes hands do. Good Centaur deductions are rare: 29 brilliant ones in 582 full readings, against 113 deceptions.
- 10:58, campaign gbo4: the designer's three-Pyre decks IN5 to IN8, 50 games each, against two-Pyre DF5, DF6, HD7 and CD8. Registered: pooled, the three-Pyre decks get half a mark more and
  more games of 8 or above. Refuted if the difference is under 0.2 at about 160 games a side. One replay a night, because replays are as different as two nights; Haiku in one seat of
  five and only every fifth night skewed, because Haiku tables are dull and 823 skewed games have answered whether skill counts.

**What makes a night interesting (designer, 474 marked games, not yet tested on fresh ones).** At least one small team
needs a partner. Nights of 3-2-1 and 3-1-2 are marked the same (0.01 apart, give or take 0.30), about 1.1 above 3-1-1.
Doubling both small teams adds 0.4 (give or take 0.2). Late Centaur wins that were earned (47 games) came from the talk:
who knew a thing too early, counting copies, joining scraps about a moved card, a broken bargain. None came from the 39
nights of 3-1-1. So the three-Pyre test should compare nights by team counts as well as decks. The Herder looked good
(4 of 10) and then gave 1 of 12 on fresh games.

**Two more flagged games, both count.** In gbo3-DF6-d18-r1-3-24 a Haiku seat opened a documentation page and reports
seeing no game data. In gbo3-WP7-d5-r2-3-24 a Haiku Hollow Sage posted a draft that hinted at its own team ("I've seen a
Werewolf-team card"). Two players worked out what that meant and it lost the game for the Werewolves. A slip of the
tongue is part of a real table, so the result stands, but a draft posted by accident is a fault in the seat's tools.

**11:15, third look.** 413 games of the run, none invalid. The first IN decks are being played; no results yet. Twelve workers, about 30 games in play.
- Workers that ask at the same moment are given the same night: five played gbo3 KF5 d1 r2 at once. They count, as replays, but gbo4 wants new nights. A worker
  should wait a few random seconds before its first `next`, or `next` should lock. For the next run.
- *About the process*: win shares have told us what they can tonight (team counts decide, one card does not show). What is still unknown is which nights are worth playing, and only the
  readers answer that. So each new deck gets no more games than its readers' test needs, and a new card gets a test of its use (is it used, and when) before any test of its effect. The
  Day Mare's planned comparison, 40 games a side for a difference it could not have seen, was cut to 25 games of one deck for that reason.

- 11:20, **new tables**: in the first test game of the new players Anthropic's safety check stopped 8 of 12 seats at their first turn ("reasoning_extraction"). The new prompt had asked
  players to write out their private thoughts. That request is gone: notes are now one line of claims and suspects. If it happens again, the new players stay out tonight and only the
  cheaper seats and the speaking clock are used. Never ask a seat to write out its reasoning.
- 11:20, the Day Mare (pull request 150) waits for the next run: in the new layout an answer learned during the talk may not reach the player in time.
- 11:27, **epoch gym-4** (pull request 152, [PLAYERS.md](../gym/PLAYERS.md)): a clock that counts speaking time, questions usually answered next, nights chosen by the players where the
  game is not skewed, ten new players by five rival authors. Without the request for private thoughts no seat was stopped. Trial: two workers took six games, two of them skewed at seven
  seats; the rest stay on the old commit until those are recorded clean.
- 11:27, campaign gbo5 replaces gbo4 when the trial is clean: the same question on the new tables, three-Pyre IN5 IN6 IN7 WP6 P7 against two-Pyre DF5 DF6 HD7 TD6 TS7, 34 games each, so
  about 170 a side. No eight-seat decks: they cost most and the ladder needs them least. One night in four is skewed.
- To try a commit with a few workers: move PIN and live.json, wait until enough workers have claimed (`ledger/claims`), move both back. It took four minutes for two workers.
- 11:38, **the trial is clean**: six games, two skewed at seven seats among them, all valid, no missed turn, no seat stopped. A game now takes 3.5 to 6 minutes instead of 10 to 20, with 19 to 31
  messages. All workers move to gbo5. Twelve workers now play about as fast as 48 did, so there is no need for 24; targets go up to 60 games a deck.
- 12:10, 33 games on the new tables, all valid. **Correction: they take about 15 minutes, not 4.** The six trial games ran at 7 seconds a turn; with every worker on the new tables a turn takes about
  25. The cause is not known. So 12 workers would have left quota over, and 12 more were asked for. Judge pace by a full load, not by a trial.
- 12:10, are the new tables better? The designer's blind pairs, 28 of 40: 6.29 against 6.11, not shown. Fewer dull games (1 against 8) and fewer very good ones (5 against 10): too many players
  invent stories at once. I read two whole games: the talk is the most natural so far, but honest Centaurs lie as a habit, and six of the players share one dialect. Both went to the authors.
- 12:10, targets cut to 24 a deck, because the queue had filled DF5 and IN5 first and the quota allows about 200 more games.
- 12:28, **two registered ideas refuted** on the new tables (116 gbo5 games read blind). A small team with a partner: forecast +0.8, refuted under 0.4, found -0.27 (give or take 0.36). Three-Pyre over
  two-Pyre decks: forecast +0.4, found -0.48 (0.26). Judge IN5 to IN7 on balance alone. Old against new tables, all 42 pairs: +0.12 (0.36), not shown; the narrower spread did not hold up either.
  What holds in both sets: Haiku seats cost marks, and longer talks are marked higher.
- 12:30, *about the process*: across 40 decks and two kinds of table, no deck has been shown to be more interesting than another. What moves the marks is who plays and how long they talk. The next
  test uses the talk clock, which gbo5 draws by chance (5, 7 or 10 minutes): marks by the clock given, not by the length played.
- 12:30, gbo5 changes course: 139 games in, 300 an hour now with 24 workers. The rest go to what Chris can use: the built-in decks (Pyre Six, Assayer Six, Pyre Seven, Pyre Eight) and the best
  alternatives (DF6, TD6, AF6, WP6, TS7) on the more human tables. Question: do Pyre Six and Assayer Six still lean to the Werewolves (57% and 46% on the old ones)? Yes if above 45% over 30 games.
- 12:42, **the clearest answer of the night: a longer clock makes better games.** Marks by the clock given at random, 158 games on 116 nights, blind: 7 minutes over 5 is +1.06 (give or take 0.31), 10
  over 5 is +1.06 (0.35). Dull games fall from 19% to 7% and 6%; readings with an earned deduction rise from 37% to 66% and 77%. Forecast beforehand: +0.3. The draw stays as it is, so tonight's
  remaining games are a fresh check. Whether to raise the default from 5 to 7 minutes is Chris's choice, asked by the designer.
- *About the process*: this came from a factor set by chance inside every campaign, at no extra cost. Each campaign should carry one or two such factors that a host can really change.
- 12:56, 262 games on the new tables, 769 in the run, all recorded games valid. Interim results in [gbo5.md](../research/results/gbo5.md), written now because the quota may run out at any moment.
  Assayer Six gives the Pyre 0 of 20 games here, against 28% before; Pyre Six again leans to the Werewolves (52% of 21). Two Pyre cards are too few and three too many at some sizes,
  so the counts have to be tuned again whenever the players change.
- 13:22, **the clock result is confirmed** on 185 fresh games with the bar set beforehand (at least 0.5): 7 and 10 minutes together +0.80 (give or take 0.24) over 5. All 343 games: 7 minutes +0.88
  (0.20), 10 minutes +1.11 (0.22). Partners and a third Pyre card stay refuted on 343 games.
- 13:24, **the week's quota ran out** and stopped every thread at once, 36 minutes before the reset. 888 valid games in the run: 507 on the old tables, 381 on the new. About 60 games in play were
  lost. From 68% at 10:56 UTC to 100% about 500 games were played with the designer's readings and the authors' work beside them, so 15 or more games per 1% (double usage).
  Workers resumed by themselves at 14:00, recorded what they had and found the gym closed. Nothing new was played on the new week's quota.

**Answers**

1. Six seats: DF6 is in range on both kinds of table (35/35/30 over 91 games, 41/30/27 over 36). TS6 and MF6 lean to the Werewolves.
2. Eight seats: CD8 41/29/29 over 24 games, a lead only. DF8 has too few games. CA8 got none.
3. Homes: AM6 and KE8 have too few games to say. Not a question to go on with, because one card can't be seen in under about 1,000 games.
4. A mirror of the Sage: dropped, because decks do not differ in how far skill decides.
5. Do Pyre Six and Assayer Six still lean on the new tables (over 45% Werewolves)? Assayer Six yes, 57% of 35. Pyre Six no, 40% of 44.

**Process, looking back.** The best result came from a thing set by chance in every game, the clock. The worst use of quota was the first 390 games: win shares of decks whose balance could have been
forecast from their counts. Next time start with the readers and a few such settings, and play only decks that pass `deals.ts`. Save results early: the end came without warning, and nothing was lost
only because the interim results were already merged. What the next run asks first: [gbo5.md](../research/results/gbo5.md), "Next run, first".
- 14:05, **players must not reach the live app.** One player seems to have called the live app's chat tool (gbo5-WP6-d5-r1-3-18, void). From the next run every player is an agent of type `seat`, which has Bash
  and nothing else (checked by asking one). First step of the next run: one worker, one batch, to see that it plays.

## Run 3: 24 December 2026, campaign gbo2 (epoch gym-3)

Budget: the rest of a normal weekly limit (roughly 650 games). Chris: exhaust it, with moderate emphasis on skill, and improve
this process itself.

**Questions**

1. Do the leaders of run 2 (DF5, PF5, AS6, CA8, CD8, P8) and the presets (PY6, P7, P8) stay balanced under the live talk?
2. Is there a good seven-seat deck? CA7, CD7, CP7, TS7 and the designer's PA7, MI7, SP7, HD7, AF7, SH7, BL7, SB7. Yes if one
   keeps P(balanced) over 60% at 40 or more games.
3. Does a true mirror (Moonsage) blunt skill against an imposter that must invent its look (Blinkered Sage)? TS7 against BL7,
   AS6 against BL6. The designer registered 10 or more points of sway; under 5 in both would refute it.
4. Do the methods work: how large a probe, how much the scoreboard's order can be trusted, whether forecasts earn their tokens?

**Decisions**

- 10:02: the first batch (3 games) used up the whole 900 s day: with Haiku and Sonnet seats a turn takes about 25 s and a first
  turn 60 s, one voice at a time. Talk that is cut by the clock is not the talk we want to measure, so the day is now 1,500 s (it
  still ends when everyone is ready) and a seat keeps the floor for 120 s instead of 60. A seat played without its style because
  its first turn was cut short in its tool output: the style is now printed before the rules. No epoch change for 8 games.
- 10:06, a check of the method on run 2: each roster's nights were split in half, 200 times, and one half's shares used to
  foretell the other's. The old scoreboard (prior worth 3 games) did worse (log loss 1.982) than calling every roster average
  (1.881); best was the average roster mixed in as 60 to 100 games (1.881). The true spread between rosters is about 8 points
  for the Centaurs, 4 for the Werewolves, 5 for the Pyre, and flip rates did not differ more than chance allows. So the order of run
  2's table was mostly luck, and decks were dropped on it that are probably fine. New: `sim/balance/prior.ts` learns that weight
  from the ledger; the scoreboard and the scheduler both use it.
- 10:08: hence fewer rosters, deeper. Twelve core rosters go to 20 games and then on; ten others get 10. Every second night
  is skewed (was every third): replays with mixed tiers mainly measure flip rate, which has not told rosters apart.

- 10:34: the first 31 worker games were clean and their talk ended by itself (12 to 27 minutes a game). Asked for 24 more
  workers. About 30 fill the account's limit on sessions running at once: the idle lead then lost its container for 20
  minutes. Next time: at most 24 workers, and the lead must not sit idle.
- 11:09, 142 games, none invalid. **Under the live talk skill decides a lot**: the favoured team won 65% of 69 skewed games, 36% if
  skill did not matter (against Haiku 29 of 41, against Sonnet 16 of 28). Centaurs find the Werewolf team 66% of the time on
  Opus, 56% on Sonnet, 40% on Haiku, 32% at random. Counted sway 43 +- 7 points; run 2, under the old talk, gave 24.
- 11:09: DF5, the five-seat preset, went to the Centaurs in only 4 of 27 games. To 40 games before anyone acts on it.
- 11:10: two Haiku seats of worker g30 saved their own turn to a file against the brief. Searched the notes and talk of 134 games
  for names from other tables and for file paths: none. The games count.
- 11:20: new ranking number, *follows* (SKILL.md). Targets: the mirror pairs, DF5 and PF5 to 40 games; the presets to 30.

- 11:40, 259 games, none invalid. The favoured team won 91 of 145 skewed games (63%, no-skill rate 35%); counted sway 43 +- 5. Finding the
  Werewolf team: Opus 70%, Sonnet 50%, Haiku 37%, random 33%. A mirror among the imposters does not blunt it (gap 33 +- 11
  with one, 30 +- 9 with only a disguise).
- 11:50: **what decides a night is how many players each team gets, far more than which cards.** A lone Centaur never won at five or six
  seats (0 of 50 games in runs 2 and 3), not even on Opus against Haiku (0 of 4). Five seats, runs 2 and 3, as Centaurs-Werewolves-Pyre at dawn, shares in that order:

  | teams | games | run 2 | run 3 |
  |---|---|---|---|
  | 3-1-1 | 88 + 9 | 43/27/32 | 33/33/33 |
  | 2-1-2 | 76 + 26 | 28/33/42 | 35/35/31 |
  | 2-2-1 | 54 + 12 | 13/78/11 | 17/75/8 |
  | 1-2-2 | 30 + 12 | 0/60/40 | 0/83/17 |

  Those are swings of 30 to 60 points, where whole rosters differ by 4 to 8. DF5 deals 3-1-1 only 28% of the time.
- Hence a new, optional table rule, off by default: **One of each in the centre** (`mixedCentre`): "The centre is dealt at least one card of
  every team in the deck." With three teams and three centre cards every deal then has the same team sizes. Test: XD5, XP5, XT6,
  XP7, XP8 are DF5, PF5, TD6, P7, P8 with the rule. Predicted from the team sizes alone: XD5 and XP5 about 40/28/32 (3-1-1), XT6 the
  same (4-1-1), XP7 42/24/33 (4-1-2), XP8 50/34/16 (4-2-2). It fails if no team's share comes nearer to even than
  in the parent, or if players who know the team sizes make nights less open (follows under the parent's).
- 12:05, a leak in the count, found by worker g17: a seat that gave up mid-game (mostly Haiku) was still counted, because the
  rule looked at the share of turns missed and a dead seat misses few. About 3% of games. `sound` in sim/gym/epoch.ts now sets
  aside any gym-3 game with a seat that never voted, and its night is played again. The ledger itself is not edited.
- 12:05, 317 games counted: the favoured team won 117 of 181 skewed games (65%, about 35% if skill did nothing): 71% against
  Haiku, 56% against Sonnet.
- 12:12, quota: Chris's meter read 49% at 12:09 with 364 games recorded and about 28 batches in flight; some of the 49% was
  earlier work, so 1% buys 7.5 games or more. That leaves about 400 to 700 games at 220 an hour.
- 12:12, 353 games counted, 13 of XD5 (38/46/15; its parent DF5 21/48/31). Too few to read. With that much quota left, the
  centre-rule rosters and their parents go to 45 to 55 games each: a team's share is then known to about 7 points instead of 10.
- 12:25: several seats copied their own turn to a file because their shell cut the long first turn (workers g2, g19, g30). Turns now
  come in parts of 24,000 characters (sim/seat.ts), so no seat needs to read any file, and the brief says that only GAME OVER
  ends a game. Same epoch: what a player is told is the same.
- 12:55, 517 games counted (238 in the last hour). **The centre rule does what it says to the team sizes, but it helps the
  Centaurs**, because everybody then knows how many of each team sit at the table. Shares as Centaurs/Werewolves/Pyre:

  | rule | games | shares | parent | games | shares |
  |---|---|---|---|---|---|
  | XD5 | 47 | 55/28/17 | DF5 | 47 | 26/47/28 |
  | XP5 | 28 | 46/32/21 | PF5 | 36 | 44/47/8 |
  | XP7 | 22 | 68/5/27 | P7 | 37 | 22/38/41 |
  | XP8 | 27 | 33/26/41 | P8 | 41 | 39/29/34 |
  | XT6 | 12 | 50/33/25 | TD6 | 2 | too few |

  My prediction for XD5 (40/28/32) missed: Centaurs 15 points higher. By the test set at 11:50 the rule helps PF5, leaves P8 as it
  was, and makes DF5 and P7 worse. Skill counts as much with it (follows 62 to 64%).
- 12:55, second round: decks built for the rule, with fewer Centaurs at the table. YE5 always 2-1-2, YE6 always 3-1-2, YE7 always 3-2-2,
  sizes that were near even without the rule. Predicted: Centaurs about 12 points above, the Werewolves about 8 below, the shares
  these sizes had without it, so YE5 45/27/28, YE6 42/28/30, YE7 40/28/32. If a Centaur share passes 50% in two of the three,
  the rule cannot be balanced by counting cards and is dropped.
- 13:35, 664 games counted. YE5 (always 2-1-2) went 58/13/35 over 31 games: a lone Werewolf that everybody knows to be alone loses. Of
  the same sizes without the rule, 33/36/31. Cleanest pair, 4-1-2 at seven seats with the same cards: P7 32/41/26 (34), XP7 56/15/28
  (39). The mirror prediction is refuted: follows 31 of 45 with the Moonsage, 32 of 53 with the Blinkered Sage. Interim results
  saved in ../research/results/gbo2.md in case the quota ends abruptly. Still to come: YE7 (3-2-2) and YE6.
- 14:12, 782 games counted (447 skewed, follows 66%), 811 recorded: at least 8.8 games per 1% of the meter. The decks built for the
  centre rule: YE5 54/17/34, YE6 44/24/35, YE7 24/59/17. Only YE5 passes 50% Centaurs, so by the letter of the test the rule stands,
  but it does not earn its place: with known sizes one Werewolf is too few (17%) and two are too many (59%), and no deck with
  it is clearly more even than AS6, DF5 or P8 without it. It stays an option, off, and is not recommended.
- 14:12, the rest of the quota goes to what Chris may want to decide: the presets (PY6 leans to the Werewolves, 57% of 23) against
  AS6, and TS7 as a seven-seat deck beside P7, each to 55 to 75 games.
- 15:05, 983 games counted, 1,022 recorded: about 12.9 games per 1% of the meter if the quota ends about now. `maxSlots` lowered to 10
  for the last batches. PY6: 23/57/20 over 60 games, the only preset that is lopsided. AS6 27/47/29 over 77, TS7 29/43/31 over 58.
- 15:32: my quota estimate was too low: 1,125 games recorded and no limit in sight, so at least 15 games per 1%. The queue ran dry
  (every roster at `maxGames` 60) and one worker stopped. Refilled with about 550 games on the open questions: a more even six-seat deck
  (TS6, MF6, DF6 beside AS6 and PY6), eight seats (CA8, CD8, DF8), seven (TS7, CD7, CA7), and homes for the Kindler and the Mirage (KF5, MP6).
  Next time keep `maxGames` well above the plan while quota is unknown.
- 15:35: the weekly limit stopped all 28 workers, minutes after the refill, so none of its games finished. 774 games were
  recorded after the 49% reading: about 15 per 1%. Final: 1,138 games, 1,097 counted. No name from another table in the talk or notes of 1,133 games.
- 25 December, Chris: reset the weekly limit, finish what is in progress, then stop. The gym is paused; the queue still holds the refill.

**Answers** (full results: ../research/results/gbo2.md)

1. DF5, P7 and P8 stay balanced under live talk, PF5 and AS6 nearly so. PY6 does not. CA8 stays balanced too (41 games); CD8 was not played.
2. A good seven-seat deck: yes, TS7 (99% at 60 games), and P7 turned out fine too.
3. A true mirror does not blunt skill; the designer's prediction is refuted.
4. Methods: go deep, pull scores to the average, judge skill by *follows*; forecasts are not worth their tokens.

**Decided by Chris, 25 December:** no single default for six players: Pyre Six and Assayer Six are both built in, and the Assayer is a
primary card.

**Next run, first:** "Next run, first" in the results file.

## Between runs: 24 December 2026, skill is measured (epoch gym-3)

Chris asked that rosters also reward the cleverer side. New: [SKILL.md](SKILL.md), `sim/balance/skill.ts`, Haiku seats, and
skewed draws, whose model tiers are dealt by team at dawn. The scoreboard's "good" now includes sway.

- From run 2 (old talk, so a lead only): a team all on Opus against all Sonnet wins 24 points more often than the other way
  round (90% interval 18 to 29). 1,146 games cannot tell rosters apart in this (chi-square 51 on 61). Centaurs on Opus vote
  for the Werewolf team 63% of the time, on Sonnet 52%, at random 32%.
- Chris worries that imposters who mirror a Centaur card exactly leave skill nothing to find. In run 2 Opus Centaurs
  find the Werewolf team 12 points more often than Sonnet ones with such an imposter in play, 10 with none.
- Five trial games of DF5 worked (5 games prove the machinery, nothing about DF5). One night, three times, with Opus on a
  different team each time: Centaurs lost, Werewolves won, Pyre won. In the last, an Opus Phoenix changed its story twice
  on purpose until an Opus Kindler could lead the Haiku seats to burn it.
- Ready to run: campaign `skill1` (240 games).

## Between runs: 24 December 2026, the talk changed (epoch gym-3)

Until now every AI seat wrote at once and a round's messages appeared together, with at most 4 messages each. Two matching
messages of one round therefore proved that neither had copied the other, which no real table offers, and in run 2 nearly
every seat used up its 4 messages. Now the day is one live conversation without a cap. **All results up to run 2 were
measured under the old talk**, the choice of DF5 as the five-seat preset included. The next run should first replay the
leaders and the recommended decks. Two replays of old draws (DF5/d5, P8/d1): 14 and 26 messages where the old talk had
17-18 and 31-32, about 92k and 95k tokens a seat (before: 88-90k), 3 and 8 minutes a game (before: about 4 and 5).
Players now discount a claim because it came after the one it matches. The day timer is 900 s so that 8 seats fit.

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
- 12:21, 1,017 games counted. 5 more were thrown out: two Echo nights (SD8 draw 3, UD8 draw 3) came out differently on
  replay although the final cards matched. Cause not found; the fingerprint check catches it. The One Night cards make the
  best new decks: CD8 (Two Foals plus the Cutpurse) 42/26/35 with 11.5 of 16 replays flipping, CA8 34/34/31 with 9 of 15.
  DF5 holds at 43 games (40/33/28, 13.7 of 22). DF8 slid to 17% Pyre at 36 games. Now at half speed; the last games go to
  the leaders.
- Quota: the all-models meter read 38% at 11:03 UTC and 71% at 11:56. 448 games (2,964 seats) were recorded in between, so
  1% is about 13.6 games or 90 seats, and a full double week is about 1,350 games. Plan from 11:57: full speed to 12:20,
  half speed, then no new game once about 285 more are recorded (about 92%), so running games finish by about 96%.
- 12:31: paused at about 93% of the weekly quota by the ledger; 1,155 games recorded, 1,122 counted. All 21 workers stopped
  cleanly.

**Answers** (full results: ../research/results/gbo1.md)

1. Two Pyre cards at seven and eight seats: the 9 December Pyre lean is gone even with three (P8 27%). With two, the Pyre is
   often too weak.
2. Firefly: no. FF8 gave the Pyre 0 of 8, and FF7 leans to the Centaurs with 12% for the Werewolves.
3. PY6 and MP6 no longer look balanced (9 and 12 games). AS6 is the best six-seat deck.
4. Primary cards still without a balanced home: Kindler, Mirage, Hush, Spooker, Drover, Herder and Stray Herder.
5. No forecasting principle beats an unprimed forecaster. Use forecasts only to rule out lopsided decks.

**Decided by Chris, 24 December:** DF5, Two-Foal Pale Pyre, replaces Little Pyre as the recommended five-player preset.

**Next run, first:** seven-player decks CA7, CD7, CP7, TS7; then DF5, CA8 and AS6 on new draws with self-planned nights; and
the Echo nights that do not replay identically.

## Run 1: 9 December 2026, campaigns c1 to c3 and the family census (epoch gym-1)

403 games of 8 rosters. PY6, MP6, LP5 and EM8 balanced; GP5, P7 and P8 leaned to the Pyre. Opus beat Sonnet by about
half a logit; no member of the player family could be told apart. See ../research/results/gym-run1.md and joint-g0.md.
Spreading replays over many draws settled no single draw; judge rosters, not draws.
