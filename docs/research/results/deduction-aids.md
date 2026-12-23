# Deduction aids for AI Centaurs (9 Dec 2026)

Question (ai-players-results.md, "Unknowns" item 3): the remaining Centaur losses look like good lies, not mistakes.
Would a deduction aid in the turn request help AI Centaurs vote out a Werewolf?

**Answer: no.** A claim ledger changed almost no votes, and the whole-game results show no gain. Centaurs mostly lose
because they are outvoted, not because they cannot track who claimed what. The aid ships **off by default** as an
opt-in for experiments.

## The aid

`shared/claims.ts` reads the day talk and builds a "Claim ledger" block. `buildRequest` adds it to speak and vote turns
when `TurnInput.aids` includes `"claim-ledger"` (one-shot request format only; the newer conversation format ignores `aids`). The block holds:

- each seat's latest role claim, with changed claims flagged;
- over-claims against the deck (for example two Sage claims for one Sage card) and claims of roles not in the deck;
- reported looks at other seats and at centre cards, each marked as matching or clashing with a claim;
- an "if every claim were true" check: where the Werewolf-team cards would have to be.

The `"liar-teams"` option (v2) adds a short section on who has a reason to lie. It warns that the Phoenix lies to *get*
voted out. It was added because the plain ledger flagged the Phoenix's clumsy over-claim and pulled votes onto it.

Unit tests: `shared/claims.test.ts`.

## Method

All games used Pyre Eight (8 seats, 3 centre cards) on a local Convex backend in a cloud container. Each of the 8
seats was a separate Claude Opus subagent, driven by `sim/ai-runner.ts --brain agent` and `sim/seat.ts`. Timers were
dusk 150 s, day 900 s and vote 180 s on playtest tables.

There were three arms:

| arm | aids |
|---|---|
| control | none |
| ledger | `claim-ledger` |
| ledger v2 | `claim-ledger`, `liar-teams` |

Spec: `sim/ai/deduction-aids.json`. Report: `python3 sim/da-report.py`.

The counterfactual vote test (`sim/cf-build.ts`, `sim/cf-score.py`) took every vote turn of a seat dealt a
Centaur-team card in those games: 98 turns in all. Each turn was re-asked three times, with no aid, with the ledger
and with ledger v2. The talk and notes were held fixed, and no answering agent saw the same situation twice. This
isolates the aid's effect on the vote decision from game-to-game noise.

## Results

### Whole games (30 valid)

| arm | games | Centaurs | Werewolves | Pyre | a wolf voted out | Centaur votes on a wolf card | Centaur votes on the Phoenix |
|---|---|---|---|---|---|---|---|
| control | 11 | 3 | 6 | 2 | 3 | 16/35 (46%) | 2 |
| ledger | 10 | 3 | 2 | 5 | 3 | 13/29 (45%) | 8 |
| ledger v2 | 9 | 1 | 5 | 3 | 2 | 16/27 (59%) | 2 |

A wolf card means a held Werewolf or Hollow Sage. The Pyre column counts Pyre wins, including shared ones.

The differences are within noise at these sample sizes. The one consistent signal is that the plain ledger drew Centaur
votes onto the Phoenix (8 votes against 2), which gave the Pyre wins. V2 removed that effect.

### Counterfactual votes (98 situations x 3)

| variant | vote on a wolf card | vote on the Phoenix |
|---|---|---|
| no aid | 43% | 16% |
| ledger | 41% | 20% |
| ledger v2 | 44% | 19% |

Paired by situation, adding the ledger changed whether the vote hit a wolf in 8 of 98 turns: it gained 3 and lost 5.
V2 changed it in 7: it gained 4 and lost 3. At vote time, Opus already tracks the claims; the ledger adds nothing it
does not already see in the talk.

Phoenix votes were high in the ledger-arm situations even with the aid removed (32%). The pull toward the Phoenix
therefore came through the *talk*, where the ledger also appears on speak turns, not through the final vote prompt.

## Why Centaurs lose

The losses are mostly structural rather than errors of deduction:

- **They are outnumbered.** A table averaged 3.0 Centaur-team players against 2.3 Werewolf-team players and 2.4 Pyre
  players. Pyre seats voted for a wolf card in only 9 of 72 votes.
- **Their votes split.** All Centaur voters picked the same target in only 16 of 30 games.
- **Swapped cards turn voters.** In several games a seat dealt a Werewolf held a Centaur card after the Rustler or a
  swap, still played as a wolf, and was voted out by its old pack (for example da-lt-3 and da-lt-10).

## Recommendations

1. Keep both aids off for real tables. Neither improved play, and the plain ledger helps the Pyre.
2. To lift Centaur results in Pyre Eight, look at the vote rather than at deduction. Candidate levers are a balance
   change (Pyre incentives to join a wolf vote) and prompt guidance on consolidating one Centaur target. This needs
   its own A/B test.
3. Use the counterfactual vote test (`sim/cf-build.ts`) for future prompt and aid ideas. It costs about one game's
   tokens for 98 paired decisions, and it detects effects that 30 whole games cannot.

## Tooling added

- `sim/ai-runner.ts --brain agent --queue DIR` lets agents (for example Claude Code subagents) answer each turn
  through files. Specs gain `aids` and `playtest`.
- `sim/seat.ts DIR <code|label> <seat>` serves a seat's next turn (question first) and waits up to 90 s.
- `sim/run-pair.sh` starts runners for game labels.
- `AI_BATCH_MS` (since 24 Dec 2026 `AI_ANSWER_MS`) overrides the AI release batch window, for slow agent seats.
- Playtest tables may set any timer up to 1800 s.
