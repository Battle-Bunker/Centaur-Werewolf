# Game Balance Optimisation

A standing process that makes the game better balanced: it invents and trims cards, composes rosters, predicts how they
will play, plays them with AI players, and learns from the difference. Agents make the decisions; the simulator is one
of their instruments.

**To run it**, Chris says "run Game Balance Optimisation", perhaps with a quota or a deadline. The session that gets
that becomes the **lead** and follows this page.

| Read | For |
| --- | --- |
| [INTENT.md](INTENT.md) | what Chris wants, in his words, and his standing decisions |
| [JOURNAL.md](JOURNAL.md) | what earlier runs found, decided and left open |
| [SKILL.md](SKILL.md) | how far skill decides a roster: the measure, the skewed games, what is known |
| [../gym/WORKER.md](../gym/WORKER.md) | how a worker thread plays games |
| [../gym/PLAYERS.md](../gym/PLAYERS.md) | how the AI players are written, by rival authors, and how they learn between games |
| [../gym/PREDICT.md](../gym/PREDICT.md) | how the rival predictors forecast and are scored |
| [../design/gym.md](../design/gym.md) | the statistics and the ledger |
| [../gym/GAMEDB.md](../gym/GAMEDB.md) | finding played games by what happened in them |

## The parts

| Part | Who | Owns |
| --- | --- | --- |
| Lead | one thread, Opus | the question, the quota, the queue, the pin, the decisions, the journal |
| Role designer | one thread, Opus, all run long ([DESIGNER.md](DESIGNER.md)) | why decks play as they do, roster proposals, new and reworked cards, shorter texts |
| Forecaster (only when PREDICT.md says so) | one thread launching blind predictors | forecasts before play, scores after, better principles |
| Workers | many threads | playing and recording games, nothing else |

On a small budget (under about 60 games) the lead does all four in turn. Only the project's coordinator can start
threads: ask it, giving each thread's exact instructions. Every thread may use subagents; Chris asked for that.

## A run

### 1. Take stock (10 minutes)

Read INTENT and the last JOURNAL entry. Run `npx tsx sim/balance/report.ts` for the scoreboard. Note what changed in the
game since the last run (`git log` on `shared/` and `convex/`): a change that could shift every game bumps
`HARNESS_EPOCH` in `sim/gym/epoch.ts`; a logic change to one card bumps that card in `gym/role-versions.json`.

### 2. Choose the questions

Write down, in a new JOURNAL entry, two to five questions this run should settle, what result would answer each, and
what you will do either way. Good questions come from the scoreboard: why is this deck lopsided, which card does it,
does this fix work, which primary card has no balanced home. Do not simply continue the old queue.

### 3. Size it

- One seat costs about 88k tokens; a game about 590k. A worker fills 20 seats, two or three games at a time. Under
  live talk (since 24 December) a game takes 12 to 28 minutes and a worker plays about 8 an hour; 28 workers made 220 an hour.
  The account runs only about 30 sessions at once: start at most 24 workers, or a waiting lead or designer loses its machine. On 23 December 1% of the all-models meter bought about 13.6 games (90 seats) during double
  usage, and about 15 on 24 December, so expect about half that in a normal week. On 30 December (double usage
  again) 33% to 68% covered 392 games and some other work, so at least 11 games per 1%. Nobody in a thread can read the meter: ask Chris for the percentage
  at the start and partway, and work out the games per 1% from two readings and the ledger.
- Plan for less than you think you have, then ramp: test with one batch, start 8 workers, double once their games
  record clean, and keep adding while the pace would leave quota unused at the deadline.
- Write the interim results (step 6) before the limit is near: it stops the lead too.
- When the limit hits, every game in flight dies. Workers start at different moments, so a few games die, not all. Near
  the expected end lower `maxSlots` in `$GYM_HOME/live.json`, so that less is in flight.

### 4. Start the parts

1. Set `gym/policy.json` (campaign, `stopNewGamesAt`), write `gym/campaigns/<id>.json` with `order: "explore"`, all three
   models and `skew` ([SKILL.md](SKILL.md); `gym/campaigns/skill1.json` is an example), merge,
   write the merge commit to `$GYM_HOME/PIN`, run `npx tsx sim/gym/cli.ts resume`, and play one batch yourself.
2. Give the role designer the questions and the scoreboard; start a forecaster only for the cases in
   [PREDICT.md](../gym/PREDICT.md), "When to run it". Forecasts are registered before a roster's games; nothing waits for them.
3. Ask for workers with the prompt in WORKER.md.

### 5. The cycle (about every 100 games or 40 minutes)

This is the optimisation. Each time round:

1. **Look.** `report.ts --write` and `skill.ts --write`, and read two or three full games of the most surprising roster (`$GYM_HOME/runs/`). The
   table says that a deck is lopsided; only the talk says why. `sim/gamedb/cli.ts sync`, then `find` picks the games
   to read by what happened in them ([GAMEDB.md](../gym/GAMEDB.md)).
2. **Explain.** Write one sentence of cause for each surprise, and the change that would prove it wrong. Prefer
   one-card changes: two decks that differ by one card say what the card does.
3. **Decide**, and log it in the journal:
   - *Go deep, not wide.* Rosters differ by only about 4 to 8 points in a team's share, and 20 games of one cannot show that:
     in run 2 a roster's first 20 games foretold the rest worse than "it is the average roster" did. So play 10 to 12 core
     rosters 40 to 60 times, and give the others 10 games each as leads about their cards, read across all decks that hold them.
   - *Drop* a roster (campaign `weight: 0`) once P(balanced) is under 60%. It is already pulled to the average roster
     (`sim/balance/prior.ts`), so a low value means something.
   - *Read* before you praise or drop: a deck's place comes from its games, see "What we look for".
   - *Confirm* the best on fresh draws. The best of many noisy rosters flatters itself.
   - *Prefer*, between rosters that are equally balanced and flip as often, the one the cleverer team wins more often
     (follows, then sway). A deck that flips but has no sway is a coin toss, not a contest.
   - *Mind the team sizes.* How many players each team holds at dawn moves a night by 30 to 60 points, a card by 5 to 10. Before
     changing a card for a lean, look at how often the deck deals two Werewolves against two Centaurs, or a lone Centaur.
   - *Rework* the card behind a lean, or one with no balanced home. Ask the designer; new version, new count.
   - *Add* rosters that use neglected primary cards, or that answer the next question.
4. **Exchange.** Send the designer what cards did, and the forecaster what is new. Ask each what it would play next.
5. **Steer without stopping.** Edit the campaign copy in `$GYM_HOME/campaigns/`, drop rosters in `$GYM_HOME/rosters/`,
   move the PIN to a new tested commit. Workers pick all of it up at their next batch.

### 6. Finish

When quota or time is out: `cli.ts pause`, `record`, `sim/gamedb/cli.ts sync`, `report.ts --write`, `skill.ts --write`, `predict.ts score`, and the joint fit
(`sim/gym/joint.ts --boot 10`; about 2.5 minutes for 1,100 games, and `--cv 5` did not finish in 9). Then:

- Write the results to `docs/research/results/<campaign>.md` and copy the scoreboard beside it.
- Complete the JOURNAL entry: answers, surprises, what the next run should ask first.
- Revise the module itself: numbers that were wrong, steps that wasted games, predictor principles that lost.
- Tell Chris in one short message: the best rosters, the cards changed and why, what principle predicted best, and any
  decision that is his (usually whether a roster becomes a recommended preset).

## Screen decks first

`npx tsx sim/balance/deals.ts` forecasts a deck from its make-up alone: how many Centaur, Werewolf-team and Pyre cards it holds. It costs nothing,
and forecast from the games of the others it comes closer to a roster (8.3 points off) than calling it average does (9.3; chance alone gives about
6). So ask it before queueing a deck, and look at **lopsided deals**: Chris wants fewer nights that favour one team, and this is their share. What a
roster does beyond the forecast is the work of its cards. It knows only three-team decks, without "one of each in the centre".

## What we look for

Chris, 30 December 2026 ([INTENT.md](INTENT.md)): **a good roster is one that often makes interesting games.** Skill matters in them, and deceptions come off or fail
at the last minute to a clever deduction or gambit. Numbers are a check on that, not the aim, and none of them is to be pushed to its best value.

1. **Read games.** What interesting means, who reads and how far the readers can be trusted: [INTERESTING.md](INTERESTING.md). A deck is called good only after its games
   were read. No number alone promotes one.
2. **Balance is a gate, and a wide one.** Each team wins somewhere between its share of the players and an even share, give or take 8 points
   (`fairRange` in `report.ts`). Inside the range no split is better than another.
3. **The rest are hints:**

| Question | Measure | Where |
| --- | --- | --- |
| Does the deal decide too often? | lopsided deals | `deals.ts` |
| Does the talk decide? | flips | `report.ts` |
| Does the cleverer side win? | follows, sway | `report.ts`, `skill.ts` |
| Is the second half of the talk worth having? | escaped: the front suspect at half-time was not eliminated | `suspense.ts` |

Drop a measure that no decision used in two runs, and add one when a finding came from reading that a number could have shown. A run with only AI players
judges AI players' games: whether they are like people's is a question of its own, kept by the thread that builds the players.

## A run has no last step

Chris, 30 December 2026: a run is a continuous process that also reasons about roster design, about this process, and about
what is worth measuring, and it goes on until the quota is gone. So:

- The cycle in step 5 repeats until the usage limit stops it. Answering the questions is no reason to stop: choose the next ones, and
  keep the queue longer than the quota (`maxGames` high).
- The designer works beside the games, and what it finds decides what the workers play next.
- About every third cycle the lead looks at the process instead of the decks: which rule of this page wasted games, which measure would
  have shown the finding sooner, which number no decision ever used. Change the page or the tool there and then, and log it under **Process**.
- Any minute can be the last. Merge findings after every cycle; there may be no step 6. The next run finishes what is missing.

## The weekly run

A scheduled task in the project, "Weekly werewolf balance run", starts a lead every Wednesday at 7:11 PM Sydney time, on the
quota left that week. What differs from a run Chris asks for:

- It ends when that week's quota does. The limit resets on Thursday at 1:00 AM Sydney time and the run must not eat into the new week, so
  `stopNewGamesAt` is 15 minutes before the reset (a game takes about 13). It is a guard, not a plan: use enough workers to run out before it. Set it before
  `resume`, in `gym/policy.json` and in `$GYM_HOME/live.json`, which overrides it.
- A worker that hits the usage limit is restarted automatically just after the reset, and only its own session can cancel that.
  Being cut off is expected. Past its cutoff the gym starts nothing, so a restarted worker stops at once.

## Rules for cards

- A card's text is a budget. A new or changed card should be explained in one or two short sentences that a new player
  gets on first reading. If an exception needs its own sentence, change the logic instead of adding the sentence.
- A small logic change that needs fewer words and keeps the balance is an improvement in itself.
- Judge the primary set by reach: how many balanced rosters each primary card belongs to ("of them balanced" in the
  scoreboard). A card that only works in one deck is a candidate for rework, or for the extended library.
- Change one thing at a time, under a version bump, so that the games can say what it did.

## Rules for evidence

- Random play is never evidence of balance. It only finds crashes.
- Under 40 games a roster's row is a lead. Say how many games stand behind every claim.
- Replays share a deal and a night, so a flip shows that the talk decided. Always play draws at least twice.
- AI players are not people. A finding about them is a hypothesis about the table; play-tests by people outrank it.
