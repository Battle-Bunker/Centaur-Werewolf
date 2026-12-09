# Gym run 1 (9 Dec 2026): results and reflections

Campaign c2, epoch gym-1. 187 games recorded (6 invalid, all from unanswered seats), 95.6M metered
subagent tokens over 1,178 seat-games. Run ended when the weekly quota ran out at 12:57 UTC; no games
started after that. Full ledger snapshot: [gym-run1-status.md](gym-run1-status.md). Raw ledger and runs:
`/mnt/project-files/gym/ledger/`, `/mnt/project-files/gym/runs/`.

Every game is a day-only replay of a fixed draw (deal seed + random-target night), with seats drawn from
the 8-member family x {opus, sonnet}. "Pyre" below includes Pyre-only wins (logged as winningTeam "nobody").

## Rosters (6 draws each, 3-5 replays per draw)

| roster | games | Centaur | Werewolf | Pyre | score | read |
|---|---|---|---|---|---|---|
| EM8 | 19 | 9 | 5 | 5 | 0.48 | best balanced 8-seat; no draw went one way |
| MP6 | 21 | 6 | 7 | 8 | 0.48 | balanced; d1 leans Centaur, d4 leans Werewolf |
| PY6 | 21 | 6 | 8 | 8 | 0.47 | balanced; d2 went Werewolf 3/3 |
| LP5 | 20 | 7 | 8 | 6 | 0.36 | balanced overall but draw-driven: d1 Centaur 4/4, d6 Werewolf 4/4 |
| CH7 | 20 | 5 | 5 | 10 | 0.30 | Pyre-leaning |
| GP5 | 21 | 3 | 7 | 11 | 0.16 | Pyre-heavy; Centaurs only win d5 |
| P7 | 19 | 6 | 2 | 12 | 0.11 | Pyre-heavy, Werewolves nearly shut out |
| P8 | 19 | 1 | 4 | 14 | 0.07 | Pyre wins every draw's majority |

Score = live minus lopsided posterior, scaled by the smallest team's share (see status file).

## Players (team-adjusted edge over expected wins)

Top: sphinx@opus +10 pts (71 seat-games), gambler@opus +6, prosecutor@opus +6, shepherd@sonnet +5.
Bottom: ledger@sonnet -12, mouse@opus -11, storyteller@sonnet -5, sphinx@sonnet -5.
Opus members average a small positive edge, Sonnet a small negative one, but the spread between
members on the same model (sphinx vs mouse on opus: 21 pts) is larger than the model gap.
The c1 seat-prompt players (opus-plain +32 on 19 games) are too few games to read.

## Reflections

1. **No draw reached the stop rule.** With three teams, 3-5 replays rarely give P >= 0.85 either way,
   so every draw is still "unsettled". The campaign spread games across all 48 draws instead of
   finishing any. Next run: either drop minReplays-first breadth for depth (finish a draw before
   opening another) or relax confidence to 0.75 for three-team draws.
2. **Pyre-heavy decks are the main balance problem.** P8, P7 and GP5 give Pyre 58-74% of games.
   The 6-seat decks (MP6, PY6) and EM8 look healthy. Candidate fix to test: fewer Pyre-favouring
   centre cards or a weaker Pyre win condition in the 7-8 seat decks.
3. **Some draws are decided by the deal.** LP5 d1/d6, GP5 d1/d5, P8 d1 and PY6 d2 went the same way
   in every replay. These are the "lopsided draws" Chris's definition wants to make rarer; a roster's
   share of such draws is the second number to optimise after overall balance.
4. **Player evidence is thin.** ~60-75 seat-games per member gives about +/-12 pts of noise, so only
   the extremes (sphinx@opus, ledger@sonnet, mouse@opus) are worth acting on. No prompt was mutated
   in this run; the family stayed fixed.
5. **Throughput.** 8 sessions (this thread plus 7 workers) at ~20 seats each recorded 187 games between
   11:39 and ~13:00 UTC, roughly 140 games/hour, ~80k tokens per seat.
