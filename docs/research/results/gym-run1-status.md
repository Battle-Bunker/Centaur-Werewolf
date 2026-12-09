# Gym status (2026-12-09T14:01Z, epoch gym-1, campaign c2)

**PAUSED** (npx tsx sim/gym/cli.ts resume to continue)

Spend metered: 95.6M subagent tokens over 1178 seat-games (cap 2000M). Games recorded: 187 (6 invalid). Open claims: 0.

## Rosters

| roster | seats | games | draws settled | live | lopsided | outcome shares | score |
|---|---|---|---|---|---|---|---|
| LP5 | 5 | 20 | 0/6 | 0 | 0 | centaur 7, pyre 6, werewolf 8 | 0.36 |
| GP5 | 5 | 21 | 0/6 | 0 | 0 | pyre 11, werewolf 7, centaur 3 | 0.16 |
| PY6 | 6 | 21 | 0/6 | 0 | 0 | pyre 8, centaur 6, werewolf 8 | 0.47 |
| MP6 | 6 | 21 | 0/6 | 0 | 0 | centaur 6, pyre 8, werewolf 7 | 0.48 |
| P7 | 7 | 19 | 0/6 | 0 | 0 | centaur 6, pyre 12, werewolf 2 | 0.11 |
| CH7 | 7 | 20 | 0/6 | 0 | 0 | centaur 5, pyre 10, werewolf 5 | 0.30 |
| P8 | 8 | 19 | 0/6 | 0 | 0 | pyre 14, werewolf 4, centaur 1 | 0.07 |
| EM8 | 8 | 19 | 0/6 | 0 | 0 | centaur 9, pyre 5, werewolf 5 | 0.48 |
| MP5 | 5 | 0 | 0/6 | 0 | 0 |  | - |
| GP6 | 6 | 0 | 0/6 | 0 | 0 |  | - |
| HS6 | 6 | 0 | 0/6 | 0 | 0 |  | - |
| EM7 | 7 | 0 | 0/6 | 0 | 0 |  | - |
| CH8 | 8 | 0 | 0/6 | 0 | 0 |  | - |
| HH8 | 8 | 0 | 0/6 | 0 | 0 |  | - |

Score = (mean P(live) - mean P(lopsided) + 1)/2 x min(1, smallest team share x number of teams). P(live): every team wins >= 0.2 of this draw's replays (0.15 with 3 teams); P(lopsided): one team >= 0.8; Dirichlet(0.5) posterior.

## Players (team-adjusted)

| player | seat-games | won | expected | edge | by team |
|---|---|---|---|---|---|
| opus-plain | 19 | 13 | 6.9 | 32 pts | Werewolf team 3/5, Pyre 4/5, Centaur team 6/9 |
| sphinx@opus | 71 | 34 | 26.6 | 10 pts | Centaur team 15/34, Pyre 15/22, Werewolf team 4/15 |
| gambler@opus | 64 | 28 | 24.1 | 6 pts | Werewolf team 6/16, Centaur team 8/28, Pyre 14/20 |
| prosecutor@opus | 57 | 24 | 20.5 | 6 pts | Centaur team 13/29, Werewolf team 6/14, Pyre 5/14 |
| shepherd@sonnet | 61 | 25 | 21.9 | 5 pts | Werewolf team 9/22, Centaur team 7/25, Pyre 9/14 |
| sonnet-quiet | 19 | 8 | 7.1 | 5 pts | Centaur team 3/10, Pyre 4/6, Werewolf team 1/3 |
| opus-coalition | 28 | 12 | 10.8 | 4 pts | Centaur team 3/12, Werewolf team 4/6, Pyre 5/10 |
| skeptic@opus | 59 | 25 | 23.7 | 2 pts | Centaur team 8/21, Werewolf team 4/13, Pyre 13/25 |
| ledger@opus | 77 | 30 | 28.5 | 2 pts | Werewolf team 4/21, Pyre 15/22, Centaur team 11/34 |
| prosecutor@sonnet | 60 | 24 | 23.1 | 1 pts | Centaur team 5/23, Pyre 11/21, Werewolf team 8/16 |
| storyteller@opus | 65 | 24 | 23.3 | 1 pts | Centaur team 12/37, Werewolf team 1/12, Pyre 11/16 |
| opus-ledger | 22 | 8 | 7.9 | 0 pts | Centaur team 2/7, Pyre 3/5, Werewolf team 3/10 |
| shepherd@opus | 62 | 23 | 23.7 | -1 pts | Pyre 14/21, Werewolf team 3/16, Centaur team 6/25 |
| gambler@sonnet | 49 | 17 | 18.2 | -2 pts | Pyre 7/14, Centaur team 5/20, Werewolf team 5/15 |
| skeptic@sonnet | 63 | 22 | 23.6 | -2 pts | Centaur team 7/27, Pyre 8/19, Werewolf team 7/17 |
| mouse@sonnet | 77 | 25 | 27.0 | -3 pts | Centaur team 12/41, Pyre 8/16, Werewolf team 5/20 |
| sonnet-pressure | 18 | 6 | 6.9 | -5 pts | Werewolf team 3/5, Centaur team 1/7, Pyre 2/6 |
| sphinx@sonnet | 71 | 22 | 25.6 | -5 pts | Pyre 8/17, Centaur team 9/30, Werewolf team 5/24 |
| storyteller@sonnet | 74 | 23 | 27.1 | -5 pts | Centaur team 9/36, Pyre 9/20, Werewolf team 5/18 |
| mouse@opus | 63 | 16 | 22.9 | -11 pts | Centaur team 4/27, Werewolf team 6/20, Pyre 6/16 |
| ledger@sonnet | 61 | 15 | 22.0 | -12 pts | Centaur team 7/28, Pyre 3/15, Werewolf team 5/18 |
| sonnet-plain | 20 | 4 | 6.5 | -13 pts | Werewolf team 2/6, Centaur team 1/12, Pyre 1/2 |
