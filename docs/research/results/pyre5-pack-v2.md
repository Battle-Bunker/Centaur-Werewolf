# Little Pyre: does prompt pack v2 tip the 5-seat game towards the Werewolf team? (9 Dec 2026)

Follow-up 5 of [ai-players-results.md](../ai-players-results.md): Little Pyre with pack v2 had gone W5 of 7, so we
asked whether pack v2 (base prompt + pack-claims, vote-check, weigh-evidence) tips the game towards the Werewolf team.

**Answer: no.** In a matched A/B of 36 games, pack v2 and the base prompt produced the same spread of winners.
Pack v2 did what it was built for (no wolf claim collisions), but that did not turn into extra Werewolf-team wins.

## What was played

| Batch | Deal | Games | Pack v2 | Base prompt |
| --- | --- | --- | --- | --- |
| F6 two-wolves-lure | fixed (players-5 scenario F6, seed 16, whole night scripted) | 10 + 10 | W4 C4 P2 | W5 C3 P2 |
| Little Pyre natural | the built-in 5-seat preset, random deals | 8 + 8 | W2 C3 P2, C+P 1 | W2 C5 P1 |
| **Pooled** | | **18 + 18** | **W6 C7 P4 (+1 C+P)** | **W7 C8 P3** |

W = Werewolf team, C = Centaurs, P = Pyre alone, C+P = Centaurs and Pyre both. Arms were interleaved, one v2 and one
base game per batch, so time of day cannot explain a difference.

- **Werewolf-team wins:** 6 of 18 with pack v2 against 7 of 18 without it. Last week's W5 of 7 was noise (or came
  from the old harness), not from the pack.
- **Pack collisions (both wolves claim the same role in their first message):** 7 of 14 two-wolf base games, and 0 of
  12 pack v2 games. The pack-claims rule works. Crude count: the first role named in each wolf's first message.
- **Vote bands (F6 + natural):** pack v2 had majority 12, plurality or split 5, unanimous 1. Base had majority 11,
  plurality or split 4, unanimous 3. Both arms stayed talk-live.
- **F6 is still talk-live** in this harness: three different winners in each arm (W, C and P). The old F6 replays
  went W5 C4 P1, so the scenario looks the same.
- Messages per game: 18.0 (v2) against 19.0 (base) on F6, and 18.4 against 18.3 on natural deals.

## How it was run (and how it differs from earlier batches)

- **Cloud only.** A local Convex backend (`CONVEX_AGENT_MODE=anonymous npx convex dev`, `AUTH_DEV_BYPASS=1`) ran in a
  cloud session. The `claude` CLI is not signed in there, so `sim/ai-runner.ts` got a new `--brain queue`. It writes
  each seat's turn to `/tmp/cw-queue/<label>/seat<n>/<k>.req.json` and waits for `<k>.ans.json`. One Claude subagent
  per seat (Opus, the session's model) answered through `sim/ai/seat-wait.mjs`, and could see only its own seat's
  prompts. Up to 4 games ran at once (20 subagents is the session's limit), about 3-4 minutes each.
- **The model kept its own context for the whole game.** Each `claude -p` call starts empty, but a subagent remembers
  its earlier turns in the game. The prompts already carry the table talk and the seat's own notes, so it gains little
  information that way. This is the main difference from the R-1/R-2 harness. Both arms used the same harness.
- **Timers:** dusk 150 s, day 420 s, vote 120 s (the runner's default for natural games is 150/420/60; the vote was
  raised because a subagent takes longer than one CLI call). F6's old replays used day 240 s. Discussions ended with
  everyone ready, well before the timer (150-300 s per game).
- **F6's night is fully scripted** (both wolves skip the scent, the Lure dresses itself as a Werewolf, the Centaur
  glances at centre card 0, the Sentry has no step), so only the day differs between replays.
- **Cost:** no metered dollars (subagents run on the session's plan, not the API). About 85k subagent tokens per
  seat per game, about 15M tokens in all.
- **Defects:** LP-base-03 was first played with one seat unanswered (a launch slip) and was discarded and replayed.
  Five other games lost a single speak turn when the vote opened while that seat was still writing. That is harmless
  because the seat's last lean still counts as its vote.

## Files

- Spec: `sim/ai/pyre5/ab.json` (labels F6-v2-NN, F6-base-NN, LP-v2-NN, LP-base-NN).
- Per-game records: `docs/research/ai-players/pyre5-games.jsonl`. The raw requests and answers stayed in the session's
  `/tmp`.
- Run a game: `npx tsx sim/ai-runner.ts games sim/ai/pyre5/ab.json --brain queue --only F6-v2-01`, then start one
  subagent per seat that loops on `node sim/ai/seat-wait.mjs /tmp/cw-queue/F6-v2-01/seat<n>`.
