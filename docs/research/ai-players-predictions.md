# AI players: predictions registered before the roster and mechanics games

Written 1 Dec 2026, after the calibration pilot's first game and before any roster or mechanics game. Each test is a
small all-Opus sequential comparison (stopped at the first different winner or after 3 identical outcomes), so a
"confirmed" or "falsified" here is a direction seen in a handful of games, not a rate.

| # | Configuration | Prediction | What would falsify it |
| --- | --- | --- | --- |
| P1 | Night noise 3% on a top roster | Changes almost no looks (expected under 0.3 noisy looks per game), yet liars cite noise as cover in at least a third of the games where a look contradicts a claim. The table discounts honest seers, so the Centaurs win less often than at 0%. | Noise is never mentioned, or Centaur results are unchanged and nobody uses noise as an excuse |
| P2 | Night noise 15% | The talk is about noise. Seers hedge their own looks, and fixed scenarios become talk-live where they were swept at 0%. | Same winner every time; noise mentioned but not decisive |
| P3 | The planned night (current) on last week's top rosters (Little Pyre 5, Pyre Six 6, Shadow Court 7) | The dynamics survive: each roster produces at least two different winners within its first 3-4 natural games, with Pyre baiting and decoys still deciding games | A roster swept by one team in every game played |
| P4 | A copier (Echo) under the turn-zero rule (copies the dealt card) | True duplicate claims appear and the table reads them as lies. Werewolf-team players hide behind "maybe a copier", so a copier deck favours the Werewolf team more than the same deck without it. | Agents resolve duplicates correctly as copier and original, and the Centaur result is unchanged |
| P5 | `revealInstance` on, with two Rustlers (a duplicated mutating card) | Barely used: under 1 game in 3 mentions a place in a stack, and outcomes are unchanged | Place in the stack decides a game |
| P6 | A custom night order with the Sage reading AFTER the movers (Rustler, Pickpocket) | Reads now see moved cards. The Sage's claims are contested more ("you read after the swap"), and the Centaurs win less than in the default order | No change in claims or results |
| P7 | A primary-library-only deck at 6 (Hush + Spooker + Drover) | Playable and talk-live, with the Hush rarely used by AI (under half the games where it is held) | Swept, or the Hush decides most games |
| P8 | 8 players (Pyre Eight, Hollow Sage) | Still Centaur-leaning (at least 3 of 4 games), as last week (18-2) | Wolves or Pyre win at least half |
| P9 | Prompt heuristic against wolf claim collision (a fixed rule for which census-safe role each pack member claims) | Removes the collision in the scenario that showed it and raises the wolves' win count there | Collisions persist, or wolves win no more |
