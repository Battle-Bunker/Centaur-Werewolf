# AI players: results of the all-Opus simulations (1 Dec 2026)

Machine-readable companion: [ai-players/results.json](ai-players/results.json). Every game is listed in
[ai-players/games.jsonl](ai-players/games.jsonl); the meter is [ai-players/budget.json](ai-players/budget.json).
Method and calibration: [ai-players-budget.md](ai-players-budget.md). Predictions were registered before the games in
[ai-players-predictions.md](ai-players-predictions.md).

All evidence below comes from full games where every seat was an AI player on the strong tier (Opus, medium effort),
driven through the real game server by `sim/ai-runner.ts`. Random play was never used. A cheaper model was used only
as a triage tagger (`sim/ai-tag.ts`) to suggest which failures to read; its tags are marked "triage" and are never
the evidence for a conclusion. Samples are small: a "confirmed" or "falsified" is a direction seen in a handful of
games, not a rate.

## Budget against the cap

| Item | Games | List-price cost |
| --- | --- | --- |
| Calibration pilot | 3 | $4.90 |
| I-1: varied games, base prompt | 10 | $13.40 |
| A/B pack-claims on a fixed scenario | 6 | $5.17 |
| I-2: varied games, prompt pack v2 | 10 | $14.22 |
| R-1: rosters and mechanics (P1-P8) | 38 | $50.42 |
| R-2: 8-player follow-up, noise-aware A/B | 11 | $17.62 |
| Spectator game (screenshots) | 1 | $1.07 |
| Triage tagger (cheap model, 61 calls) | | $0.42 |
| Smoke and cache-TTL test calls | | $0.29 |
| **Total** | **79** | **$107.51 of the $220 cap** |

About $112 of the cap is unspent. No call reported a rate or usage limit. The mean cost was $0.97 for 5 seats, $1.26
for 6, $1.46 for 7 and $1.81 for 8. Speak turns are 76% of the player cost.

## Intelligence loop: failures, heuristics and their effect

The heuristics live in `shared/aiPrompt.ts` (`HEURISTICS`). Prompt pack v2 is the base prompt plus pack-claims,
vote-check and weigh-evidence, and it is the default for both drivers. "Before" is the base prompt and "after" is
pack v2, measured on comparable natural games (the same recommended presets) unless a fixed scenario is named.

| Failure | Frequency before | Heuristic (short) | Frequency after | Cost of the test | Verdict |
| --- | --- | --- | --- | --- | --- |
| Two Werewolf-team players claim the same role | 4 of 10 games (I-1); 1 of 4 (R-2 base); fixed scenario 1 of 3 | **pack-claims**: the pack splits the centre census roles by seat order | 1 of 10 (I-2); 6 of 45 v2 games in R-1/R-2; fixed scenario 0 of 3 | $5.17 A/B + share of I-2 | Adopted |
| A wolf-team player who knows their team votes a Werewolf card | 3 in 10 games (I-1) | **vote-check**: check every vote and lean against the team of the card you hold | 1 in 10 (I-2); 1 in 38 (R-1); 1 in 11 (R-2) | share of I-2 | Adopted |
| Acting on uncheckable claims as if proven | 1.1 per game (triage) | **weigh-evidence**: first-hand facts and checkable contradictions beat uncheckable looks | 0.6 per game (triage) | share of I-2 | Adopted (triage signal only; consistent with read samples) |
| Over-talk: no seat ever passes | 52 seat flags in 10 games | **pass-when-nothing-new**: the allowance is a ceiling, not a quota | 57 in 10 games; 24.9 to 25.4 messages per game | share of I-2 | Rejected: no effect |
| Noise ignored or misused | 15 noise mentions in 4 games at 15% noise (R-1) | **noise-aware**: convict on two lines, not one look; noise is cover for liars | 9 mentions in 4 games; Werewolf team won 3 of 4 in both arms | $4.84 | Rejected: no effect |

Notes on measurement:

- The "wolf votes a wolf" flag first counted every Werewolf-team voter, which included players moved by a blind
  Pickpocket or a later Rustler. Those players could not know their team. All 7 such flags in R-1 were of that kind
  (read one by one). The flag now counts only seats that still held the card they were dealt, and the table above
  uses the refined count for every batch.
- The triage tagger's most frequent code, "impossible claim" (1.2 per game), was mostly the tagger's own error. It
  read the pack's private census as public and tagged wolves for claiming a census role, which is the intended safe
  claim. That code was not pursued.
- Many vote "mistakes" read by hand were Centaurs deceived by a good lie. That is the game working, not dumb play.

## Rosters and mechanics: predictions confirmed or falsified

Winner counts are W (Werewolf team), C (Centaur team), P (Pyre) and N (nobody). R-1 used pack v2 plus the rejected
pass heuristic, which had no measured effect.

| # | Test | Games | Result | Verdict |
| --- | --- | --- | --- | --- |
| P1 | Noise 3% on Little Pyre (5) and Shadow Court (7) | 6 (+4 at 6 in I-1/I-2) | No look was changed by noise in 10 games. Noise was mentioned in 1 game and never used as an excuse. Little Pyre W3; Shadow Court C3 | **Falsified**: at 3% noise is inert for AI players |
| P2 | Noise 15% (Pyre Six) | 4 (+4 noise-aware) | Noise mentioned 15 times; liars and honest seats both call a clashing look "noise or the Lure". W3 C1, the same in the treatment arm | **Confirmed** for the talk; the winner did not swing towards the Centaurs |
| P3 | Last week's top rosters on the planned night | 5: 7 games, 6: 8 games, 7: 7 games (I-1, I-2, R-1) | Little Pyre C2 W5; Pyre Six C5 W1 N2; Shadow Court C4 W3 (incl. 3% noise) | **Confirmed**: each produced at least two different winners |
| P4 | Echo (copier, turn zero) against the same deck without it | 4 + 3 | The table resolved copies correctly. The Echo said whom it copied, and the Sage's look shows "Echo". Copier W2 C2; control W1 C2 | **Falsified**: duplicates were not read as lies, and there was no clear shift |
| P5 | `revealInstance` with two Rustlers | 3 on, 3 off | A stack place was cited in 1 of 3 games with it on, once to clear a Rustler. On C3; off W2 C1 | **Confirmed** (barely used); the winner difference is within noise at n=3 |
| P6 | Sage reads after the movers | 4 | "You read after the swap" was argued in 1 of 4 games. C2 W1 N1 | **Falsified** (little change in talk) |
| P7 | Primary-library deck at 6 (Hush, Spooker, Drover) | 4 | Talk-live (C2 W2). The Hush cut someone in both games where a player held it | **Falsified** on Hush use (always used when held); confirmed playable |
| P8 | 8 players, Pyre Eight | 14 (I-1, I-2, R-1, R-2) | C4 W6 N4 (pack v2: C2 W3 N3 in 8; base prompt: C2 W3 N1 in 6) | **Falsified**: not Centaur-leaning, and not caused by pack v2 |
| P9 | pack-claims against wolf collisions | 6 (fixed scenario) + natural games | Collisions 1/3 to 0/3 in the scenario; 4/10 to 1/10 in natural games. Werewolf-team wins in the scenario 2 of 3 without it, 1 of 3 with it | Collision part **confirmed**; wolf wins did not rise |

Also tested: an 8-player candidate (Pyre Eight with a Hush instead of a Centaur-team card, 3% noise) went W4 in 4
games. It is not recommended.

### New this week, against last week

- **New:** the planned night (all night rules written at once) changes AI play. A Lure must dress blind, and "avoid
  known" steers it away from the Phoenix, so last week's Lure-dresses-the-Phoenix line is rarer.
- **New:** night noise at 3% does nothing at AI tables in 10 games: no look changed, nobody used it. At 15% it
  dominates the talk without helping the Centaurs.
- **New:** a copier under the turn-zero rule is handled cleanly by AI players. The Echo says whom it copied, and the
  table checks it.
- **New:** `revealInstance` and a custom night order (Sage after movers) are legal and run correctly, but AI players
  rarely build arguments on them.
- **New:** the Hush is always used when held. In the primary-library deck it keeps the game balanced (2-2). In the
  8-player candidate the Werewolf team won every game.
- **Corrected (9 Dec):** an earlier draft said Pyre Eight "went 18-2 to the Centaurs last week". That 18-2 was M1H
  (Mirror Hall with the Hollow Sage) in fixed scenarios. Last week's Pyre Eight (M2: Moonsage, Pickpocket, centre 4)
  went C6 W1 P5 in 12 games, and today's Pyre Eight (Hollow Sage, centre 3) had no earlier games. Its C4 W6 N4 now
  is a first baseline, not a shift. Replaying two of last week's fixed scenarios in the current harness gave the same
  Centaur lean (7 of 8, see `results/p8-shift.md`). The base-prompt games also went C2 W3 N1.
- **Held from last week:** Little Pyre, Pyre Six and Shadow Court remain talk-live with mixed winners.

## Recommended presets

| Seats | Preset | Why |
| --- | --- | --- |
| 5 | Little Pyre (current) | Mixed winners. The C2 W5 lean under pack v2 did not repeat: W6 C7 P4 in 18 v2 games, W7 C8 P3 in 18 base ones (9 Dec) |
| 6 | Pyre Six (current) | Centaur-leaning but talk-live: C5 W1 N2 |
| 6 (alternative) | Primary library: Hush + Spooker + Drover | 2-2, with every special power used; a good showcase of the primary library |
| 7 | Shadow Court (current) | C4 W3 |
| 8 | Pyre Eight (current), with a note that it now leans Werewolf or nobody | No 8-player candidate tested better; the Hush variant was swept by the Werewolf team |

Night noise: leave it off by default. 3% is invisible. Use 15% only as a deliberate chaos variant.

## Spectator view

An all-AI game watched by a host who sits out (`e2e/ai-spectator.cjs`, run with `AI_BRAIN=claude` for real players,
or the default fake brain for a free check). All checks pass: the host watches five AI seats without a seat of their
own, the game ends, and no AI vote was random.

![Lobby](ai-players/screens/spectator-lobby.jpg)
![Day: AI players talking, each message marked AI](ai-players/screens/spectator-day.jpg)
![Vote](ai-players/screens/spectator-vote.jpg)
![Result (taken while the result page was still turning cards over)](ai-players/screens/spectator-result.jpg)

## Unknowns and next experiments

1. **Sample size.** Every roster verdict rests on 3-14 games. The "Pyre Eight shift" was a mislabelled baseline
   (see `results/p8-shift.md`): on fixed deals the current harness matches last week (7 of 8 Centaur wins). The open
   question is now whether today's Pyre Eight (Hollow Sage, centre 3) is Werewolf-leaning; it needs its own
   fixed-deal or larger random-deal sample.
2. **Over-talk.** Every seat uses all its messages. A prompt rule did not change that. A lower `seatMessages` cap
   (3 instead of 4) would cut about 20% of game cost. Its effect on outcomes is untested.
3. **Deceived Centaurs.** The remaining losses are mostly good lies, not mistakes. Further intelligence gains likely
   need deduction support (for example a claim-count summary in the table digest), not more prompt rules.
   *Tested 9 Dec:* a claim ledger (claim counts, over-claims, look clashes) did not help: re-asking 98 Centaur vote
   turns with and without it changed about 7 votes with no net gain, and Centaurs mostly lose on numbers and split
   votes. See [results/deduction-aids.md](results/deduction-aids.md). The aid is opt-in (`aids` in sim specs), off by default.
4. **The fast tier.** Checked 9 Dec in `results/tier-check.md` (30 paired games, subagent seats): Sonnet is
   coherent but Centaurs vote worse (53% vs Opus 78% on wolf-team seats); Haiku leaks pack roles aloud. Sonnet at
   low effort is still unmeasured.
5. **Little Pyre with pack v2** went W5 of 7. **Followed up 9 Dec** ([results/pyre5-pack-v2.md](results/pyre5-pack-v2.md)): over 36
   matched games, pack v2 went W6 C7 P4 (+1 C+P) and the base prompt W7 C8 P3. Pack v2 does not tip the 5-seat game, though it
   removed wolf claim collisions (7 of 14 to 0 of 12).
