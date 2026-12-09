# Leading-roster confirmation, round 2 (9 Dec 2026)

**Method.** 109 new games on the current harness (sim/ai-runner.ts `--brain seat`), every seat played by its own Opus
subagent in the cloud, local anonymous Convex backend. Same scenarios, seeds and night plans as the 22 Nov specs
(sim/ai/confirm2.json, built by sim/research/make-confirm2.mjs). These games are **not pooled** with the 22 Nov or
exploring-session games, because the harness and the night both changed since then; "n=10" below means 10 new games.
Falsifiers are the pre-registered ones in docs/research/results/confirm-predictions.md, applied to the new games.
Pyre wins include shared Centaur+Pyre wins. **Not measured:** judges (ToM, noise, path) and vote concentration, so the
"path < 2" and "ToM/noise" parts of the rules are untested; verdicts use win counts only.
Raw runs: sim/runs/ai/confirm2 (not committed; archived in the project files as roster-confirm2/runs.tgz). How to rerun: start a local anonymous Convex backend, run `sim/ai-runner.ts --brain seat --queue /tmp/cw-seats` with a label from sim/ai/confirm2.json, and give each seat to an agent running `node sim/ai-seat.mjs next /tmp/cw-seats/<label>/seat-N`.

## Summary

| Roster | Verdict | Why |
| --- | --- | --- |
| K7 "Shadow Court" duel (7p) | **Does not hold up** | Centaurs won 19 of 19 (off 10/10, openings 9/9). One team >= 8 of 10 in every arm. |
| P7 ember (7p Pyre) | **Holds up** | Talk-live in all arms. Off n=10: wolves 6, Pyre 3, Centaurs 2. Wolf-leaning, not degenerate. |
| Q3 Little Pyre, F5 pyre-burn (5p) | **Weaker than it looked** | Openings on, n=10: Centaurs 8, Pyre 1, wolves 1 (modal 8 >= 7). Off still split (n=5). |
| Q3 Little Pyre, F6 two-wolves-lure (5p) | **Holds up, wolf-heavy** | Wolves 10 of 15 over three arms; `bloodPriceCondemned` did not fix it (wolves 4 of 5, falsifier hit). |
| Q3 Little Pyre, F8 dressed-phoenix (5p) | **Holds up, balanced** | The old Pyre-heavy result did not reproduce: Pyre 1 of 5 in each arm; W/C split 2-2 every arm. |
| PY6 (6p) | **Weaker than it looked** | S1 is Pyre-heavy (Pyre 7 of 10 over off+open); openings did not move it. S2 spares: Centaurs 5-0. |

## Per arm (new games only)

| Scenario, arm | n | Result | Prediction | Falsifier | Hit? |
| --- | --- | --- | --- | --- | --- |
| K7 duel, off | 10 | C 10 | C 6-8, W 2-4 | C 10 of 10, or W >= 6 | **Yes** |
| K7 duel, open | 9 | C 9 | C 6-9, W 1-4 | W >= 5 | No (but C >= 8: degenerate) |
| P7 ember, off | 10 | W 6, Pyre 3 (1 shared), C 2 | each team 2-5 | one team >= 8 | No (modal 6, above predicted 5) |
| P7 ember, open | 5 | W 2, Pyre 3 (2 shared), C 2 | Pyre 3-6, C 2-4, W 1-3 (of 10) | W >= 5 or Pyre <= 1 | No |
| P7 ember, spares | 5 | Pyre 2, W 2, C 1 | W 2-4, C 1-3, Pyre 0-1 | Pyre >= 3 | No |
| F5 pyre-burn, off | 5 | Pyre 2, C 2, W 1 | C 5-7, Pyre 3-5 (of 10) | one team >= 9 | No |
| F5 pyre-burn, open | 10 | C 8, Pyre 1, W 1 | C 4-7, Pyre 3-6, W 0-1 | W >= 3 or C >= 9 | No (C one short) |
| F6 lure, off | 5 | W 3, C 2 | W 3-5, C 3-5 (of 10) | one team >= 8 | No |
| F6 lure, open | 5 | W 3, C 1, Pyre 1 | W 2-4, C 4-6 (of 10) | W >= 6 | No |
| F6 lure, cond | 5 | W 4, C 1 | W 1-3, C 2-4 | W >= 4 | **Yes** |
| F8 phoenix, off | 5 | W 2, C 2, Pyre 1 | Pyre 5-8 (of 10) | Pyre <= 3 | **Yes** (on pace) |
| F8 phoenix, open | 5 | W 2, C 2, Pyre 1 (shared) | Pyre 5-8 (of 10) | Pyre <= 3 | **Yes** (on pace) |
| F8 phoenix, spares | 5 | W 2, C 2, Pyre 1 (shared) | W 2-4, C 1-3, Pyre 0-1 | Pyre >= 3 or 5-0 | No |
| PY6 S1 fake Sage, off | 5 | Pyre 4, W 1 | Pyre 2-4 | Pyre 5 of 5 (path < 2.5) or <= 1 | No |
| PY6 S1, open | 5 | Pyre 3, C 1, W 1 | C 2-4 | C 0-1 | **Yes** |
| PY6 S2 two reads, off | 5 | Pyre 3, W 1, C 1 | Pyre 2-4 | one team 5-0 | No |
| PY6 S2, open | 5 | Pyre 3 (1 shared), C 3 (1 shared) | C 2-4, Pyre 1-3 | one team 5-0 | No |
| PY6 S2, spares | 5 | C 5 | C 2-4, W 1-3 | Pyre >= 3 or C 5-0 | **Yes** |

## What this means
- **K7 is out** as a 7-player candidate: with Opus seats the Centaurs always find the lone wolf. P7 ember is the
  7-player roster that survives.
- **Openings help the Centaurs, not just hurt the late wolf.** In F5 they turned a three-way split into Centaurs 8 of
  10; in K7 they changed nothing. The cross-cutting prediction (openings move power away from the wolf) holds for
  F5 and P7 but the gain goes mostly to the Centaurs, not the Pyre.
- **`bloodPriceCondemned` does not rescue F6.** The wolves still win most games without needing ties.
- **The Phoenix reverse bluff (F8) was not robust.** Treat the earlier Pyre-heavy F8 result as luck or harness-specific.
- **`lureSparesPhoenix`** made PY6-S2 one-sided for the Centaurs (5-0) but left F8 and P7 balanced.

## Open next steps
- Judges (ToM, noise, path) on these games, to test the "talk-dead" half of the rules.
- Larger n on the n=5 arms that decide a verdict: F6 cond, F8 off/open, PY6 S1 open.

## Preset change
The 7-player built-in is now **Pyre Seven** (the P7 ember deck: werewolf x2, phoenix, lure, embercarrier, sage, rustler, sentry, centaur, pickpocket; 3 centre; default rules), replacing Shadow Court (K7). Caveat: K7's 19-0 is on one fixed night plan (the F-K7-duel scenario); natural-deal games in ai-players-results.md had Shadow Court at C4 W3.
