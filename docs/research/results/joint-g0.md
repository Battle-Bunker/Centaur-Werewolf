# Joint fit of all 9 Dec gym and census games (rosters and players together)

9 Dec 2026, after the quota ran out. No new games were played: this re-analyses the two 9 Dec pipelines as one
dataset. Gym run 1 ([gym-run1.md](gym-run1.md), 186 valid games, random-target nights) and the family census
([family-census-g0.md](family-census-g0.md), 217 games, nights played by the seats) are now one ledger: the census
games were imported as campaign `census-g0` (`cli.ts import`), and their decks match LP5 and PY6 exactly, so those
two rosters now have 152 and 122 games. The roster-confirmation games of the same day (confirm2.md) are not
included: they used fixed Opus seats with no family members.

Model (`sim/gym/joint.ts`, docs/design/gym.md section 2.4): one penalised logistic regression over every (game, team)
with roster, draw and seat-player terms (member, member by side, model). Penalties were chosen by 5-fold
cross-validation over held-out draws, intervals by a 200-sample bootstrap over games. Numbers: `joint-g0.json`.
Re-run with `npx tsx sim/gym/joint.ts --cv 5 --boot 200`.

## Headlines

1. **Roster ranking holds with players factored out.** Skew (largest minus smallest team share at family-average
   players): PY6 6%, MP6 11%, LP5 11%, EM8 12%, CH7 20%, GP5 32%, P7 33%, P8 46%. The Pyre-heavy 7-8 seat decks are
   the balance problem, as gym run 1 said; who sat in the seats does not explain it.
2. **Opus beats Sonnet head to head.** The only player term cross-validation keeps is the model: Opus seats +0.25,
   Sonnet -0.25 logits (90% interval for the gap about 0.2 to 0.9). An all-Opus team against an all-Sonnet team wins
   roughly 12 points more often than an even match. The census concluded "Sonnet is close to Opus", but every census
   table was one model on both sides, so it could not see this; only the gym's mixed tables can.
3. **No member is distinguishable yet, even with both runs pooled** (about 270-300 seats each). Adding member terms
   makes held-out prediction worse at every penalty tried, so cross-validation switches them off. The table below
   still shows them, from a strongly penalised fit, as leads only: Shepherd highest (+0.13), Mouse lowest (-0.14),
   every interval spans zero. Gym run 1's sphinx@opus +10 and ledger@sonnet -12 points were mostly the model effect
   plus noise.
4. **No draw-level signal at this volume.** Draw terms do not improve held-out prediction (log loss 0.6406 with,
   0.6407 without). With 3-5 replays and three teams, 4-for-4 runs happen by chance (about 5% of draws at LP5's
   shares), so the "decided by the deal" draws listed in gym run 1 are not yet evidence of lopsided draws.
5. **Census pairs did not share the night.** The census write-up says paired games had the same deal and night. They
   had the same deal and night seed, but the seats chose their own night actions, and only 12 of 104 pairs ended with
   the same night (fingerprint). Its "winner differed in 55% of pairs" mixes night and day variation.

## Compared with the two separate write-ups

| Question | Gym run 1 alone | Census g0 alone | Joint fit, both |
| --- | --- | --- | --- |
| Balanced rosters | EM8, MP6, PY6 (LP5 lower: two 4-0 draws) | LP5 and PY6 balanced | PY6 best (6% skew, 122 games), MP6, LP5, EM8 close; LP5 leans Werewolf (42% adjusted, interval 35-48%) |
| Pyre-heavy rosters | P8, P7, GP5 (58-74% Pyre) | not tested | same three; Pyre 52-62% adjusted, P8 Centaurs 16% |
| Lopsided draws | six draws went one way every replay | not measurable from pairs | consistent with chance at these replay counts |
| Strongest / weakest member | sphinx@opus +10 pts, ledger@sonnet -12, mouse@opus -11 | none separable | none separable; Shepherd / Mouse are the leads |
| Opus vs Sonnet | Opus members slightly positive | Sonnet about equal | Opus +0.5 logits over Sonnet in mixed tables |

Shrinkage: adjusted shares of the 19-27 game rosters are pulled toward the overall team rates by the roster penalty,
so P8's adjusted Centaur 16% (observed 5%) is a conservative reading, not a sign that seats caused the shutout.

## What changes

- **One queue.** `sim/gym/cli.ts next` now serves both goals: depth-first draws (up to 4 replays of a draw per batch,
  so draws actually finish), distinct members per table, model drawn per seat (mixed tables are what measured the
  model gap). Campaign `c3` continues c2's draws this way. The separate census runner is retired.
- **Player optimisation through whole-game wins is expensive.** With member differences under about 0.2 logits, the
  interval per member shrinks only with the square root of seats: halving today's interval takes about four times
  the games. The cheaper levers are the model choice (measurable now) and the process measures and single-call
  replays of ai-family.md section 5.
- **Lopsided draws are a roster-level estimate.** Per-draw stop rules settle few three-team draws, so the roster
  verdict on lopsided-draw share should come from the fitted draw variance of the joint model as games accumulate.

## Full fit output

Joint fit over 403 valid games (1157 team rows, 578 parameters). Ridge penalties: roster 3, draw 4, member off, member-by-side off, model 8.

Cross-validation chose no member terms (member skill did not predict held-out draws). The member table comes from a second fit with member penalty 16 and member-by-side 32; read it as leads, not measurements.

### Rosters, players factored out

Win share per team: observed, then adjusted (model prediction on the same draws with every player at the family mean, 90% bootstrap interval when run with --boot). Lopsided/live draws: share of the roster's draws whose fitted shares have one team >= 80% / every team >= 20% (15% with three teams); draw effects are shrunk, so these understate the spread.

| roster | games | draws | Centaur obs / adj | Werewolf obs / adj | Pyre obs / adj | skew | draw SD | lopsided draws | live draws |
|---|---|---|---|---|---|---|---|---|---|
| PY6 | 122 | 61 | 39% / 38% (32% to 45%) | 35% / 35% (27% to 41%) | 28% / 32% (26% to 38%) | 6% | 0.15 | 0% | 100% |
| MP6 | 22 | 6 | 32% / 30% (20% to 39%) | 32% / 31% (20% to 42%) | 36% / 40% (29% to 54%) | 11% | 0.18 | 0% | 100% |
| LP5 | 152 | 72 | 31% / 31% (25% to 36%) | 38% / 42% (35% to 48%) | 29% / 34% (29% to 39%) | 11% | 0.17 | 0% | 100% |
| EM8 | 19 | 6 | 47% / 40% (28% to 52%) | 26% / 28% (19% to 38%) | 26% / 33% (23% to 45%) | 12% | 0.12 | 0% | 100% |
| CH7 | 21 | 6 | 29% / 29% (20% to 39%) | 24% / 26% (17% to 36%) | 48% / 46% (35% to 59%) | 20% | 0.23 | 0% | 100% |
| GP5 | 21 | 6 | 14% / 20% (14% to 27%) | 33% / 33% (23% to 45%) | 52% / 52% (39% to 62%) | 32% | 0.21 | 0% | 100% |
| P7 | 27 | 10 | 30% / 29% (20% to 40%) | 15% / 22% (15% to 29%) | 59% / 55% (44% to 64%) | 33% | 0.20 | 0% | 100% |
| P8 | 19 | 6 | 5% / 16% (12% to 23%) | 21% / 24% (15% to 35%) | 74% / 62% (50% to 72%) | 46% | 0.12 | 0% | 100% |

Skew = largest minus smallest adjusted team share (lower is more balanced).

### Players, roster and draw factored out

Skill in logits of team strength: a team whose seats all have skill +0.4 beats an otherwise equal team as if it had +0.4 logits more (about +10 points near 50%). Pts = the member's average effect on its own team's win chance per seat it took. Side values are skill plus the side term.

| member | seats | skill | pts/seat | as Centaur | as Werewolf | as Pyre |
|---|---|---|---|---|---|---|
| shepherd | 268 | +0.13 (-0.11 to +0.35) | +2.6 | +0.12 (-0.09 to +0.35) n128 | +0.14 (-0.10 to +0.41) n74 | +0.13 (-0.06 to +0.38) n66 |
| opus-plain | 19 | +0.13 (-0.03 to +0.29) | +2.7 | +0.14 (-0.01 to +0.27) n9 | +0.09 (-0.10 to +0.30) n5 | +0.14 (-0.01 to +0.27) n5 |
| prosecutor | 270 | +0.07 (-0.18 to +0.28) | +1.4 | +0.07 (-0.19 to +0.28) n128 | +0.13 (-0.13 to +0.39) n70 | +0.02 (-0.27 to +0.25) n72 |
| sphinx | 293 | +0.06 (-0.17 to +0.28) | +1.1 | +0.11 (-0.13 to +0.35) n134 | -0.06 (-0.29 to +0.22) n85 | +0.09 (-0.12 to +0.32) n74 |
| sonnet-quiet | 19 | +0.03 (-0.09 to +0.15) | +0.5 | +0.02 (-0.10 to +0.14) n10 | +0.02 (-0.09 to +0.13) n3 | +0.04 (-0.10 to +0.19) n6 |
| storyteller | 293 | +0.00 (-0.18 to +0.21) | +0.1 | +0.01 (-0.19 to +0.23) n146 | -0.09 (-0.34 to +0.17) n74 | +0.09 (-0.12 to +0.36) n73 |
| opus-ledger | 22 | -0.00 (-0.14 to +0.14) | -0.1 | -0.02 (-0.15 to +0.12) n7 | +0.00 (-0.16 to +0.15) n10 | +0.02 (-0.11 to +0.15) n5 |
| sonnet-pressure | 18 | -0.01 (-0.11 to +0.10) | -0.2 | -0.03 (-0.11 to +0.07) n7 | +0.03 (-0.09 to +0.15) n5 | -0.01 (-0.13 to +0.11) n6 |
| gambler | 265 | -0.02 (-0.25 to +0.23) | -0.4 | -0.00 (-0.23 to +0.24) n121 | -0.12 (-0.38 to +0.16) n80 | +0.08 (-0.15 to +0.34) n64 |
| ledger | 281 | -0.03 (-0.24 to +0.18) | -0.7 | -0.07 (-0.29 to +0.14) n118 | -0.08 (-0.35 to +0.18) n84 | +0.07 (-0.19 to +0.31) n79 |
| skeptic | 274 | -0.07 (-0.30 to +0.20) | -1.3 | +0.01 (-0.21 to +0.27) n113 | -0.13 (-0.40 to +0.18) n86 | -0.12 (-0.33 to +0.15) n75 |
| sonnet-plain | 20 | -0.07 (-0.19 to +0.06) | -1.4 | -0.10 (-0.21 to +0.04) n12 | -0.03 (-0.17 to +0.12) n6 | -0.04 (-0.16 to +0.08) n2 |
| opus-coalition | 28 | -0.09 (-0.19 to +0.01) | -1.9 | -0.12 (-0.22 to -0.01) n12 | -0.06 (-0.15 to +0.05) n6 | -0.09 (-0.21 to +0.04) n10 |
| mouse | 299 | -0.14 (-0.35 to +0.10) | -2.6 | -0.13 (-0.38 to +0.10) n153 | -0.12 (-0.41 to +0.14) n77 | -0.16 (-0.40 to +0.09) n69 |

Models: sonnet -0.25 (-0.43 to -0.09) (1177 seats), opus +0.25 (+0.09 to +0.43) (1192 seats).
