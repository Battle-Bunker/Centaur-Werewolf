# 8-player shift test (9 Dec 2026)

**Question.** `ai-players-results.md` said Pyre Eight "went 18-2 to the Centaurs last week" and is now C4 W6 N4, and
asked whether the planned night or better Werewolf claims caused the shift.

**Finding 1: the baseline was mislabelled.** The 18-2 was M1H (Mirror Hall with the Hollow Sage) in fixed scenarios
H1, H2, H2c and S2 (`overnight-summary.md`). Last week's Pyre Eight (M2: Moonsage, Pickpocket, centre 4) went C6 W1 P5
in 12 games (`results/players-8.md`). Today's Pyre Eight (Hollow Sage, centre 3) had no games before 1 Dec. So there is
no measured "18-2 to mixed" shift for one roster; two different rosters were compared.

**Finding 2: the current harness reproduces last week's fixed-deal results.** Two of last week's fixed scenarios were
replayed with the same deck, centre, deal and scripted night. Only the harness differs: batched message release in
random order (no latency tell), prompt pack v2 heuristics, current default rules.

| Scenario | Roster | Last week | Now (4 games each) |
| --- | --- | --- | --- |
| F4 (seed 14) | M2 Pyre Eight | C5 of 5 | C3 W1 |
| H2 (seed 12) | M1H Mirror Hall + Hollow Sage | C5 of 5 | C4 of 4 |

7 of 8 games went to the Centaurs, as last week. The one Werewolf win (F4 game 2) was a 4-3 vote that took out the
Sage instead of the Werewolf at seat 4. In every Centaur win the table found the same Werewolf (F4: seat 4, H2: seat 2)
with 4-6 votes. Per-game records: `p8-shift.json`.

**Conclusion.** On fixed deals the harness change (batched release, pack v2) does not flip these scenarios. The
apparent Pyre Eight shift is better explained by comparing different rosters. Today's Pyre Eight (Hollow Sage, centre
3) needs its own baseline; its C4 W6 N4 is the first data for it, not a change from last week.

**Caveats.**
- Seats were played by Opus 5.5 subagents through a file-queue brain, not by `claude -p` Opus at
  medium effort. The cloud container has no signed-in `claude` CLI.
- Timers and the AI batch deadline were raised locally so slow subagent seats were not cut off; the prompt showed the
  longer timers. Those edits were not committed.
- Seats without a scripted plan made their own night choices.
- 4 games per scenario. Enough to rule out a large flip, not a small drift.
- Cost was not metered (costUsd 0): it drew on the cloud subagent quota, about 70k tokens per seat turn, about 390
  seat turns in all.

**Re-run.** Start a local backend, then `npx tsx sim/ai-runner.ts games sim/ai/batch-p8-shift.json --brain file --out
sim/runs/ai/shift8` and have one agent per seat answer the turn files (see the file brain in `sim/ai-runner.ts` and
`sim/ai-seat-wait.mjs`). The spec's long timers (dusk 1500 s, day 5400 s) exceed the committed limits in
`shared/commands.ts` (600 s, 1800 s); lower them or raise the limits locally first.
