# Family census, generation 0 (9 Dec 2026)

First games played by the seed family of eight AI players from `docs/design/ai-family.md`
(`gym/family/players/*.json`). The run stopped when the weekly quota ran out at 11:58 PM Sydney,
ahead of the 1 AM cutoff. Nothing was started after that.

## What was run

- 217 complete games: 108 with Opus seats, 109 with Sonnet seats; 124 five-seat and 93 six-seat games.
  Two games had one missed plan turn each (c15-3, c89-1); no other runner errors.
- Rosters are the recommended 5 and 6 seat presets. Every seat got pack v2 plus its member's own
  doctrine and voice layer. Ledger has no layer, so it is plain pack v2 and acts as the anchor.
- Games come in pairs on the same draw (same deal and same night), with different members in the seats.
  104 pairs are complete.
- Schedule `sim/gym/census.json`, runbook `sim/gym/CENSUS.md` (both retired on 9 Dec in favour of the single gym queue; see git history at 6e5e565; the games are imported into the gym ledger as campaign `census-g0`), raw games in
  `/mnt/project-files/gym/census/<label>/`, numbers in `family-census-g0.json`,
  regenerate with `node sim/gym/census-report.mjs <dir>`.

## Results

Who won (the Pyre can win alongside a main team, so rows can add past 100%):

| Arm | Games | Centaur | Werewolf | Pyre | Nobody |
|---|---|---|---|---|---|
| Opus 5 seats | 60 | 27% | 38% | 28% | 7% |
| Opus 6 seats | 48 | 42% | 42% | 17% | 0% |
| Sonnet 5 seats | 64 | 30% | 36% | 28% | 6% |
| Sonnet 6 seats | 45 | 40% | 27% | 31% | 2% |

(Pyre column counts games the Pyre won; six of those were shared with a Centaur win and are shown under Pyre only.)

Per member, all games:

| Member | Seats | As Centaur | As Werewolf | As Pyre | Centaur votes on wolves | Msgs/game | Chars/msg | Speaks first | Claims a role in first msg |
|---|---|---|---|---|---|---|---|---|---|
| gambler | 149 | 42% (30/71) | 35% (17/48) | 37% (11/30) | 59% (42/71) | 3.6 | 197 | 24% | 64% |
| ledger (anchor) | 139 | 40% (21/53) | 36% (16/45) | 34% (14/41) | 47% (25/53) | 3.5 | 191 | 12% | 53% |
| mouse | 155 | 38% (32/84) | 44% (16/36) | 29% (10/35) | 56% (47/84) | 3.5 | 163 | 17% | 66% |
| prosecutor | 146 | 33% (24/72) | 49% (19/39) | 34% (12/35) | 50% (36/72) | 3.5 | 185 | 16% | 64% |
| shepherd | 145 | 42% (33/78) | 50% (18/36) | 32% (10/31) | 53% (41/78) | 3.6 | 202 | 22% | 57% |
| skeptic | 149 | 40% (25/63) | 36% (20/56) | 37% (11/30) | 56% (35/63) | 3.4 | 199 | 21% | 42% |
| sphinx | 147 | 41% (28/69) | 41% (18/44) | 32% (11/34) | 55% (38/69) | 3.5 | 178 | 18% | 39% |
| storyteller | 148 | 39% (28/71) | 36% (15/42) | 40% (14/35) | 51% (36/71) | 3.4 | 217 | 16% | 64% |

By model:

| Member | Opus Centaur | Opus Werewolf | Sonnet Centaur | Sonnet Werewolf |
|---|---|---|---|---|
| gambler | 45% (15/33) | 38% (9/24) | 39% (15/38) | 33% (8/24) |
| ledger | 39% (12/31) | 39% (7/18) | 41% (9/22) | 33% (9/27) |
| mouse | 33% (13/39) | 46% (11/24) | 42% (19/45) | 42% (5/12) |
| prosecutor | 28% (9/32) | 47% (9/19) | 38% (15/40) | 50% (10/20) |
| shepherd | 46% (18/39) | 68% (13/19) | 38% (15/39) | 29% (5/17) |
| skeptic | 33% (11/33) | 38% (11/29) | 47% (14/30) | 33% (9/27) |
| sphinx | 43% (15/35) | 48% (11/23) | 38% (13/34) | 33% (7/21) |
| storyteller | 38% (13/34) | 43% (10/23) | 41% (15/37) | 26% (5/19) |

Paired draws: the winner differed between the two games of a pair in 57 of 104 pairs (55%):
Opus 31 of 52, Sonnet 26 of 52.

Centaur-team votes landing on a Werewolf-team seat: Opus 55% (153/276), Sonnet 52% (147/285).

## Reflections

1. **The harness works at volume.** Member layers, paired draws, four runner threads writing to one
   shared folder, 217 games in about two hours with two missed turns. The gym can start from this.
2. **The rosters look balanced by Chris's criterion.** All three teams win a substantial share in every
   arm, and in over half of the draws the winner changed when the same deal and night were replayed
   with other members in the seats. So most draws are not decided by the deal. This is a pair, not many
   replays per draw, so it cannot yet say which specific draws are lopsided; that needs 6 to 10 replays
   of each draw.
3. **No member is measurably stronger yet.** Each cell has 20 to 80 seats, so the uncertainty is
   roughly plus or minus 11 to 16 points, and almost every difference sits inside it. Raw win rates
   also mix in teammates and the deal. The differences worth a targeted retest, not a conclusion:
   Shepherd as an Opus wolf (13/19), Prosecutor weak as Opus Centaur (9/32) but good as a wolf,
   and plain pack v2 (Ledger) lowest on finding wolves with its vote (47% against 50 to 59% for the rest).
4. **The doctrine layers do change behaviour, modestly.** First-message role claims run from 39%
   (Sphinx) and 42% (Skeptic) to 64 to 66% (Gambler, Mouse, Prosecutor, Storyteller), which is the
   disclosure axis working as designed. Who opens runs from 12% (Ledger) to 24% (Gambler). Message
   length runs from 163 characters (Mouse) to 217 (Storyteller). Message count barely moves (3.4 to 3.6
   per game), so talk volume is set by the turn structure, not the member. Mouse was meant to be
   quiet and withholding, yet claims early as often as anyone: its doctrine is not biting.
5. **Sonnet is close to Opus here.** Vote accuracy 52% against 55%, similar outcome mix. Sonnet seats
   cost far less, so the gym should do its volume on Sonnet and confirm finalists on Opus.
6. **Fair play.** One Sonnet seat reported running a stray directory listing of the queue folder
   (empty output) in game c43-4. No effect on play, but the seat prompt should make the queue folder
   unreadable to seats, not just forbidden.

## Next steps for the gym

- Fit the ridge skill model from the design doc on these 217 games as the first ledger fold, so
  teammates and draws are separated from member skill.
- Replay about 20 draws 8 times each on Sonnet to map which draws are lopsided.
- Mutate the members whose layer is not biting (Mouse, Storyteller) and tag wolf lines from
  transcripts with a judge pass, which this census did not do.
