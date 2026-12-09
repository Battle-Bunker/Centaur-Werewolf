# The training gym: design

Status: design, 9 Dec 2026. Companion documents: [ai-family.md](ai-family.md) (the player family, its genome, archive
and ratings), `docs/research/roster-candidates.{md,json}` (character ideas and predicted rosters),
[../research/charter.md](../research/charter.md) (the older balance-research method this builds on).

The gym is a standing optimisation project that the owner can switch on whenever there is spare weekly quota and
switch off without losing anything. It does two things with one set of machinery:

1. **Roster discovery**: find decks (including newly invented characters) that are good by the owner's definition.
2. **Player optimisation**: improve the scaffolding and prompts of a **diverse family** of AI players, raising win
   rates without collapsing the family into one style.

Design principles, in order:

- **The game is the atom.** Every unit of work is one game (or one batch of single-call re-asks) that is an
  independent, idempotent sample. Losing a game in flight costs one game. Running one twice wastes quota but corrupts
  nothing.
- **State is a ledger, not a checkpoint.** Results are append-only rows. Everything else (scores, ratings, what to run
  next) is recomputed from the ledger by a pure function. Pausing is "stop starting games"; resuming is "fold, then
  ask what is next".
- **Only pool what is comparable.** Every row is stamped with the harness epoch and the player panel that produced
  it. Estimates never mix stamps (the 22 Nov and 1 Dec results could not be pooled with later ones for exactly this
  reason).
- **Cheap evidence first.** Free structural screens, then pre-registered predictions, then single-call re-asks, then
  day-only replays of fixed draws, then fresh-draw confirmation. Each stage only passes on what survived the last.
- **Random play is never evidence** (charter rule 5 stands). Structural enumeration is a filter, not a measurement.
- **Every game is evidence for both goals** (owner's direction, 9 Dec). There is one queue and one ledger. A game
  queued to probe a roster also rates the players in its seats; a game queued to test a player also measures its
  roster and draw. Section 2.4 gives the joint model; section 5.4 the scheduling defaults that make one game serve both.

---

## 1. Vocabulary

| Term | Meaning |
| --- | --- |
| **Roster** | Deck (one card per seat plus the centre), centre size, rule settings, night order. `rosterId = <nickname>@<8 hex of sha256(canonical JSON)>`, deck sorted. |
| **Draw** | Seating + deal + every seat's night plan + the night seed: everything that happens before anyone speaks. Identified by the server's **fingerprint** (deal, seeds, rules and every night event). `drawId = <rosterId>/<fingerprint8>`. |
| **Replay** | One game of a draw in which only the day discussion and vote are played afresh. The night is scripted from the draw (`scenario {cards, seed, plans}` in `sim/ai-runner.ts`), so plan turns cost no model call. |
| **Player** | One member of the family: a `PlayerSpec` (`gym/family/players/<playerId>.json`: model tier, shared core version, individual doctrine and voice, scaffold flags). Defined in ai-family.md. |
| **Panel** | A named, frozen set of players and the rule for seating them: `anchor@v2` (prompt pack v2, every seat, as it is today) or a family snapshot `family@gN`. |
| **Harness epoch** | An integer constant `HARNESS_EPOCH` in `sim/gym/epoch.ts`, bumped by hand whenever a change to `shared/`, `convex/` or the runner could shift outcomes (release order, timers, request format, engine rules). |
| **Stamp** | `(harness epoch, panel)`. Rows pool only within one stamp. |
| **Unit** | The smallest schedulable piece of work, with a deterministic id (section 5). |
| **Campaign** | A reviewed file that asks for a set of units toward one question ("probe roster X", "generation 3 of the family"). |

---

## 2. Objective functions

### 2.1 Roster quality (the owner's definition)

> A good roster is one where every team has a substantial win rate in most draws when re-running only the day
> discussion. Draws that massively favour one team are acceptable, but their likelihood is to be reduced.

Formalised:

- Each replay of draw `d` ends in an **outcome category**: a winning-team combination (`centaur`, `werewolf`, `pyre`,
  `centaur+pyre`, ...) or `void`. The draw has an unknown probability vector `q(d)` over categories under a given
  stamp. A team's win probability is `p_t(d)` = the total of the categories that include `t`. Shared wins count for
  both teams; voids count for nobody.
- **Present teams** of a draw: teams with at least one seat on them at dawn (card held after the night, or bitten).
  Centaurs always count. Loner cards are reported but are not teams for this purpose.
- **Lopsided draw**: some team has `p_t(d) >= 0.80`.
- **Live draw**: every present team has `p_t(d) >= tau`, with `tau = 0.20` for two present teams and `0.15` for
  three. With two teams "live" is exactly "not lopsided". With one present team, live means `0.20 <= p <= 0.80`
  (talk still decides whether that team throws it away).
- Draws are weighted as they occur naturally: uniform deals, night plans as the panel's players actually choose them,
  night randomness from the seed.

The three reported numbers, each with an interval:

| Metric | Definition | Direction |
| --- | --- | --- |
| `liveShare` | `E_d[ P(d is live) ]` | maximise (primary) |
| `lopsidedShare` | `E_d[ P(d is lopsided) ]` | minimise (the owner's stated optimisation goal) |
| `teamShare[t]` | `E_d[ p_t(d) ]`, the marginal win rate of each team | guard: every team within `[0.5/k, 1.6/k]` for `k` teams |

The scalar used to rank candidates during search is `Q = liveShare - lopsidedShare`, in `[-1, 1]`. Champions are
never chosen on `Q` alone: section 6.5 lists the guards. `absentShare` (draws where a deck team has nobody at dawn)
is reported separately; where no night move can change it, it is computed exactly from the deal enumeration and
costs nothing.

**Why posteriors, not thresholded counts.** A handful of replays cannot classify a draw. A true 50/50 draw goes 3-0
one time in four. So the gym keeps, per draw, a Dirichlet posterior over outcome categories (prior 0.5 per category
that the roster can produce) and computes `P(live)` and `P(lopsided)` by sampling it (4,000 samples, fixed RNG seed
so folds are reproducible). `liveShare` is the mean of `P(live)` over a roster's draws, with a bootstrap interval
over draws (2,000 resamples). Reports always show the raw counts beside the posteriors.

Planned refinement (not needed for v1): replace the flat prior with one fitted per roster by maximum marginal
likelihood over its draws, or with the joint model of ai-family.md
(`logit win = draw x team offset + player x side skill`), which estimates roster balance and player skill from the
same rows. The ledger row (section 4.2) carries everything both need.

### 2.2 Player quality and family diversity

Defined in ai-family.md; the gym only fixes what it must supply:

- **Skill is relative and side-specific.** Win rate is zero-sum, so a player's score is its uplift over the panel on
  the same draws, separately as Centaur, Werewolf and Pyre. Unit of measurement: a paired comparison on a banked
  draw (candidate versus its parent in the same seat or on the same team, all other seats from the panel).
- **Proxy outcomes with more data per game**: Centaur-side vote accuracy (vote on a seat holding a wolf-team card),
  wolf-side survival, random-vote and timeout rates, messages and tokens per game. One game yields one win bit but
  several vote decisions.
- **Diversity is behavioural, measured from play**, never inferred from the prompt: descriptors are computed from
  ledger rows and transcripts by a tagger (claim timing, talk volume, bluff style, vote independence, ...). The
  family archive keeps the best player per behavioural niche, so a stronger player displaces only the incumbent of
  its own niche. The gym's duty is to evaluate every candidate **against a mixed panel**, to record the descriptors
  with every game, and to refuse a family snapshot whose niche coverage is lower than the previous one's.
- **Two layers, two promotion rules.** A change to the shared core must show non-negative uplift for at least three
  niche incumbents before it is adopted by all. A change to one player's individual layer competes only inside its
  niche.
- **No talk caps.** Cost is recorded (tokens per seat per game) and used as a tie-break toward the cheaper player. No
  optimisation step may add a message cap (owner's direction, 9 Dec).

### 2.3 How the two objectives meet

Roster quality is only defined relative to a panel, and player skill is only measurable on draws where talk can
change the result. So:

- Roster search runs on one named **reference panel** (`gym/policy.json: referencePanel`, initially `anchor@v2`).
- **Live draws found by roster search are the test positions for players.** A lopsided draw says nothing about
  skill. The draw bank (section 4.3) marks each draw's posterior, and player campaigns sample from draws with
  `P(live) >= 0.5`.
- The reference panel is **advanced deliberately**, not continuously: when a family snapshot beats the current
  reference by the margin in policy, a `panel-advance` campaign replays a sample of each champion roster's banked
  draws under the new panel (drift check, about 12 games per champion). Champions that hold keep their status; the
  rest go back to `estimate`. Other rosters' old scores stay in the ledger under the old stamp and serve only as
  priors for ordering the queue.

### 2.4 One model for both goals (implemented: `sim/gym/joint.ts`)

Every valid ledger row of the epoch, from any campaign, enters one penalised logistic regression with one row per
(game, team present at the end):

```
logit P(team t wins) = base[t] + roster[r, t] + draw[d, t] + mean(S of own seats) - mean(S of other teams' seats)
S(seat) = skill[member] + side[member, side] + model[model]
```

Roster and draw terms are read with every player at the family mean, so a roster's balance is not flattered or
spoiled by who happened to sit there. Member skill is read against the same roster and draw, so a member dealt into
Pyre-heavy decks is not credited with the Pyre's wins. Penalties are chosen by cross-validation over held-out draws
(a term that does not predict held-out games is switched off), intervals by a bootstrap over games. `status` prints
the fit at default penalties; `npx tsx sim/gym/joint.ts --cv 5 --boot 200` gives the full version.

What this requires of every game, and the scheduler guarantees: the roster's deck and rules (`rosterKey`), the draw
(seed namespace + draw id, deal and night seeds, `night` random or played), and per seat the member, model, team and
result. Two seating rules keep the terms separable: seats are randomised independently of the roster and draw, and
models are mixed within tables (an all-Sonnet table against an all-Sonnet table says nothing about Sonnet's strength).

Draw kinds: with `night: "random"` a draw is deal + random-target night, and replays share one fingerprint; with
`night: "played"` (the 9 Dec census) a draw is the deal only and night choices belong to the players. Both enter the
same fit as draws of their roster.

The first joint fit (9 Dec, 403 games) is in `docs/research/results/joint-g0.md`.

---

## 3. Experiment design

### 3.1 The evaluation ladder

Shared by both tracks. Names L1 to L3 are the same as in ai-family.md.

| Level | What runs | Varies | Cost per data point | Used for |
| --- | --- | --- | --- | --- |
| **L0** static | deal enumeration, `sim/research/roster-candidates.ts`, `sim/deal-check.ts`, `sim/presets-check.ts`, scenario-check | nothing (no model) | free | reject rosters that are structurally broken; exact `absentShare` and deal-class frequencies |
| **L0p** prediction | a theorist writes ranges for `liveShare`, `lopsidedShare`, `teamShare` and a falsifier, **before** any game | nothing | one cheap model turn | ordering the queue; scored later (3.6) |
| **L1** re-ask | one decision point from a finished game (a vote, a speak turn, a plan) re-asked as a single call, with the prompt varied | one seat's one decision | about 1/40 of a game; 15 to 20 per subagent | player changes that act at a decision (vote reading, aids, core wording). Generalises `sim/cf-build.ts` + `sim/cf-score.py` |
| **L2** fixed-draw replay | a banked draw, day only | the day, and optionally who sits where | one game minus the night | roster `P(live)` per draw; paired player comparisons |
| **L3** fresh-draw game | a natural deal, players plan their own night (**harvest**) | everything | one game | sampling new draws; confirmation; league play |

**Harvesting.** An L3 game is also how draws enter the bank: the runner records each seat's plan answer from
`requests.jsonl`, the deal seed and the night seed, and writes a draw row. That game then counts as replay 1 of the
new draw, so harvesting wastes nothing. Every later replay must return the same fingerprint; a mismatch marks the
game invalid and the draw `broken` (its plans did not reproduce the night) and it is not scheduled again.

**Counterfactual votes.** `sim/cf-build.ts` re-asks vote turns with a prompt variant and scores the share of votes
that land on a wolf-held seat. The gym generalises it to `gym l1 build --from <games> --kind vote|speak|plan
--arms <playerId,...>`: for every matching request in the raw runs it writes one prompt per arm, spreads the arms
across batches so that no batch sees one situation twice, and records answers as `calls` rows keyed by
`(game, seat, turn, arm)`. Scoring is paired by situation. This is the highest-power instrument available (98
situations cost less than three games on 9 Dec) and is the first gate for every player change that can be expressed
at a decision point. Its limit: it cannot see effects that work through what a player says to others. Those need L2.

### 3.2 Sampling draws

- Draws for a roster are sampled **naturally** (L3 harvest), so their frequencies are right without weighting.
- When L0 shows that a few deal classes dominate, the planner may **stratify**: harvest a fixed number of draws per
  class (redealing with `setup.fixDeal {cards}` until the class matches, which costs no model calls) and weight each
  class by its exact frequency. Stratification halves the draws needed when one class holds most of the lopsided
  mass. It is an option per campaign (`stratify: true`), off by default.
- Draws used to **select** a roster are never used to **confirm** it (3.5).

### 3.3 Replays per draw and sequential stopping

Replays are spent where they change the answer. After each batch the fold recomputes every draw's posterior; a draw
stops receiving replays when any of these holds:

| Present teams | Minimum | Stop when | Maximum |
| --- | --- | --- | --- |
| 2 (or 1) | 3 | `P(live) >= 0.85` or `P(lopsided) >= 0.85` | 8 |
| 3 | 3 | `P(lopsided) >= 0.85` | 6 |

What that means in counts for two teams, flat prior: **2-2 or 3-2 stops as live; 5-0 stops as lopsided; 3-0 and 4-0
continue** (`P(lopsided)` is 0.77 and 0.83). Simulated behaviour of this rule (1,500 trials per row):

| True split | Ends "live" | Ends "lopsided" | Still open at 8 | Mean replays |
| --- | --- | --- | --- | --- |
| 50 / 50 | 77% | 7% | 15% | 5.9 |
| 65 / 35 | 63% | 12% | 25% | 6.1 |
| 80 / 20 (the boundary) | 30% | 35% | 36% | 6.2 |
| 90 / 10 | 10% | 59% | 31% | 6.0 |
| 97 / 3 | 1% | 86% | 13% | 5.4 |

An open draw is not a failure: its posterior still enters `liveShare` at its current value. With three present teams
ten replays leave most draws unclassified (in simulation 80 to 95% stay open), so three-team draws get a flat six
replays unless clearly lopsided, and the roster-level estimate carries the conclusion. The existing runner rule
(`stopRule: "sequential"`: stop at the first different winner or three identical) is kept only as the quick rule
for `probe`.

Parallelism and stopping interact. Run 1 (9 Dec) spread replays breadth-first and settled no draw in 187 games, so
the default is now **depth-first**: the planner fills a batch with up to `perBatch` (default 4) replays of the draw
that is furthest along, then the next, and never claims more replays of a draw than it has room for under its
maximum (finished plus in flight). A draw can overshoot its stop rule by at most one batch; the extra games are not
wasted, because each one is also a paired player comparison on that draw. `order: "breadth"` restores the old rule.

### 3.4 How many draws

The interval on `liveShare` is dominated by the number of draws `D`, about `+-1.96 * sqrt(L(1-L)/D)` plus the
within-draw uncertainty.

| Stage | Draws | Replays | Games (about) | Can tell apart |
| --- | --- | --- | --- | --- |
| `probe` | 6 | quick rule, at most 3 | 12 to 18 | clearly bad (`liveShare < 0.25`) from possibly good |
| `estimate` | +10 (16 total) | rule of 3.3 | 60 to 90 more | `liveShare` to about +-0.22 |
| `confirm` | 24 fresh | rule of 3.3 | 120 to 150 | `liveShare` to about +-0.18, plus the guards |

These are large numbers for a quota-limited project, which is why the funnel is strict, why results accumulate
across sessions under one stamp, and why allocation across rosters is adaptive: at `estimate`, the next draw goes to
the roster chosen by Thompson sampling on `Q` (draw one bootstrap resample per roster, serve the best), so weak
rosters starve without a hard cut. A roster leaves `estimate` early when the upper end of its `Q` interval falls
below the lower end of the current best's.

### 3.5 Confirmation and the winner's curse

The best of many noisy candidates looks better than it is. A roster becomes a **champion** only after `confirm`:

- fresh draws only (none from `probe` or `estimate`);
- a falsifier written before the first confirm game (the pre-registration habit of
  `docs/research/results/confirm-predictions.md`);
- guards measured on the confirm games: `teamShare` bounds (2.1); vote concentration and the judges'
  path-dependence, theory-of-mind and noise scores from the charter (I2, I3, `sim/research/judge.ts`) on a sample of
  20 games; the invalid-game rate below 10%.

### 3.6 Predictions are scored

Every prediction (from roster-candidates.json or a theorist unit) is stored as rows `{id, roster, metric, low, high,
confidence, falsifier, at}` **before** the first game of that roster under the current stamp; the fold refuses
prediction rows dated after it. When the roster reaches `estimate`, each is scored (inside or outside the range,
and a Brier score using the stated confidence). The running calibration table by author and by metric is part of
`status.md`. Its purpose: once predictions are demonstrably calibrated, the planner may let prediction order the
queue more aggressively and probe fewer candidates.

### 3.7 Player experiments

Run exactly as ai-family.md specifies; the gym guarantees:

- **Pairing.** Candidate and parent play the same draw, the same seat, the same other players, the same seat-order
  seed. The comparison is the paired difference, which removes between-draw variance (the largest component).
- **Sequential test.** After each pair of batches: Beta(1,1) posteriors on the win bit (or the proxy) for each arm;
  stop for the candidate at `P(candidate better) >= 0.90`, against at `<= 0.20`, or at the campaign's maximum. The
  honest power statement: detecting a 15-point win-rate uplift at 80% power takes about 100 games per arm, so most
  promotions will rest on L1 and on proxies, with win rate as a check that nothing got worse. Win-rate evidence
  accumulates across generations in the joint model.
- **Whose seat.** Team-level substitution (every seat of one team plays the candidate) for core changes;
  single-seat substitution for individual-layer changes and for measuring behaviour descriptors.
- **Anchors.** Each generation replays a fixed anchor suite (about 12 banked live draws on the anchor panel). A
  shift in the anchor result without a harness bump is a drift alarm that pauses the track.

---

## 4. State

### 4.1 Where it lives

| What | Where | Why |
| --- | --- | --- |
| Code | `sim/gym/` on develop | one CLI: `npx tsx sim/gym/cli.ts <command>` |
| Reviewed definitions | `gym/` on develop: `policy.json`, `rosters/<rosterId>.json`, `campaigns/<id>.json`, `family/**`, `roles/` | changes go through a PR like any other |
| **Live ledger** | `$GYM_HOME/ledger/` (default `/mnt/project-files/gym/`) | shared by every thread, outlives them, no PR between a game and its record |
| Raw runs | `$GYM_HOME/runs/<session>/<game>.tgz` (`requests.jsonl`, `result.json`, transcript) | needed only by L1, the taggers, judges and post-mortems |
| Ledger snapshot | `gym/ledger/` on develop, copied at each session end | history, review, and recovery if the shared folder is lost |
| Derived | `$GYM_HOME/derived/` and a copy in `gym/derived/`: `state.json`, `status.md`, `rosters.json`, family ratings and archive | fold outputs, never edited by hand |

The live ledger is on the shared folder, not in git, because several threads write at once and a deploy runs on
every merge to develop. The shared folder is a network mount where the last write wins, so the ledger obeys three
rules that make concurrent writing safe without locks:

1. **One writer per file.** Every thread writes only shards named after its own session id.
2. **Append only.** A row is never edited or deleted. A correction is a new row that supersedes by id.
3. **Rows are self-contained.** A fold needs nothing but the union of all shards.

`gym sync` makes the two copies agree by set union of rows (row ids are unique), in both directions, so either copy
alone is enough to resume.

### 4.2 Ledger shards and row formats

All files are JSON lines; every row has `v` (schema version), `id`, `at` (ISO time), `session`.

```
$GYM_HOME/ledger/
  games/<session>.jsonl     one row per finished game
  calls/<session>.jsonl     one row per L1 re-ask answer
  draws/<session>.jsonl     one row per harvested draw
  claims/<session>.jsonl    claim / release of units
  spend/<session>.jsonl     metered cost events
  notes/<session>.jsonl     predictions, verdicts, alarms, proposals
  control/<session>.jsonl   grants, pause, resume, policy overrides
```

**Game row** (the one table both tracks fit their models from):

```json
{ "v": 1, "id": "g_01JEXAMPLE", "at": "2026-12-09T12:04:11Z", "session": "s_ab12",
  "unit": "c_probe_p7-ember/d_3fa9c2e1/base/r2",
  "epoch": { "harness": 1, "sha": "84fde3b", "panel": "anchor@v2", "prompt": "v2+pack-claims" },
  "roster": "p7-ember@9c1d22ab", "draw": "p7-ember@9c1d22ab/3fa9c2e1", "fingerprint": "3fa9c2e1...",
  "level": "L2", "harvest": false, "dealSeed": 123, "nightSeed": 456, "seatSeed": 7,
  "seats": [ { "seat": 0, "player": "anchor-v2", "dealt": "sage", "held": "werewolf", "team": "werewolf",
               "won": true, "vote": 3, "randomVote": false, "votes": 1, "leans": [3, 3, 5], "messages": 4 } ],
  "outcome": "werewolf", "winners": ["werewolf"], "pyreWon": false, "eliminated": [5],
  "presentTeams": ["centaur", "werewolf"],
  "seconds": 231, "tokens": { "seats": 402000, "other": 0 }, "turns": 31,
  "errors": [], "valid": true, "raw": "runs/s_ab12/g_01JEXAMPLE.tgz" }
```

`valid` is false when the fingerprint does not match the draw, when any seat's vote was random because its turn
timed out, when more than one speak turn errored, or when the game hit the wall-clock guard. Invalid games stay in
the ledger (they cost quota and their rate is a health metric) but enter no estimate.

**Draw row**: `{ id: drawId, roster, fingerprint, dealSeed, nightSeed, cards, plans, presentTeams, class, source:
"harvest" | "authored" | "stratified", harvestedIn: gameId, epoch }`. `plans` is exactly the `scenario.plans` object
the runner already accepts.

**Call row** (L1): `{ id, unit, fromGame, seat, turn, kind, arm (playerId or variant id), answer, parsed: { vote |
say | rules }, scored: { onWolf, onPhoenix, ... }, tokens, epoch }`.

**Claim row**: `{ id, unit, action: "claim" | "release" | "done", expires }`. **Spend row**: `{ id, unit?, what:
"game" | "l1" | "theorist" | "judge" | "overhead", tokens, seats?, seconds }`. **Control row**: `{ id, action:
"grant" | "pause" | "resume" | "policy", ... }` (section 7). **Note row**: `{ id, kind: "prediction" | "verdict" |
"alarm" | "proposal", ... }`.

### 4.3 The draw bank

The union of draw rows, joined by the fold to each draw's outcome counts and posterior **per stamp**. It is the
shared asset of the two tracks: roster search fills it, player work reads it (`P(live) >= 0.5`), anchors are a
frozen list of drawIds in `gym/policy.json`. A draw is never deleted; a harness bump simply means its counts under
the new stamp start at zero while its plans remain reusable (after one replay confirms the fingerprint still
reproduces).

### 4.4 The fold

`gym fold` reads every shard and writes `derived/state.json` deterministically (same shards, same bytes):

- per stamp and roster: stage, draws with counts and posteriors, `liveShare`, `lopsidedShare`, `teamShare`, `Q`,
  intervals, prediction scores, verdict;
- per campaign: manifest of units with status `done | claimed | open | stopped | blocked`;
- family tables handed to ai-family.md's fitting code (ratings, archive, descriptors);
- budget: spend by track and session, calibration, what the current grant has left;
- health: invalid-game rate, timeout rate, drift alarms, calibration of predictions.

`gym status` renders `status.md` for the owner: what the grant has left, the roster leaderboard with raw counts,
the family table, what ran this session, what is queued next, and anything waiting on the owner. A fold over the
whole ledger must stay under a few seconds at 10,000 games; no incremental cache is needed before that.

---

## 5. Units, campaigns and the queue

### 5.1 Unit ids are deterministic

```
<campaignId>/<drawId or "new-k">/<arm>/r<k>          a game (L2, or L3 when the draw is "new-k")
<campaignId>/l1/<batch k>                            a batch of single-call re-asks
<campaignId>/theory/<k>                              a theorist or post-mortem turn (no game)
<campaignId>/judge/<gameId>                          a judge or tagger call
```

Because ids are deterministic, two threads that both ask "what is next" compute the same candidates, and a claim
row is enough to keep them apart. There is no separate job-queue file to corrupt: **the queue is a function of the
campaign files and the ledger.**

### 5.2 Campaign files

`gym/campaigns/<id>.json`, reviewed and merged like code:

```json
{ "id": "c_probe_p7-ember", "kind": "roster-probe", "track": "roster", "priority": 5,
  "roster": "p7-ember@9c1d22ab", "panel": "anchor@v2",
  "draws": { "harvest": 6 }, "replays": { "rule": "quick", "max": 3 },
  "seats": { "model": "opus", "timers": { "dusk": 150, "day": 420, "vote": 120 } },
  "maxGames": 18, "falsifier": "liveShare < 0.25 after 6 draws", "createdBy": "s_ab12" }
```

Kinds: `roster-probe`, `roster-estimate`, `roster-confirm`, `panel-advance`, `anchor-suite`, `family-generation`
(its manifest of L1, L2 and L3 jobs is specified in ai-family.md), `l1-test`, `theory` (propose rosters, characters
or player mutations; mine post-mortems from lost games), `judge-sample`.

The planner may **create follow-on campaigns itself** when policy says so (a roster that passes `probe` gets a
`roster-estimate` campaign), writing them to `$GYM_HOME/campaigns-auto/` so work continues mid-session; they are
copied into `gym/campaigns/` at checkpoint. Hand-written campaign files always win on priority.

### 5.3 `gym next`

`gym next --slots N [--seats-free M]` is the only way work is handed out:

1. `sync`, then `fold`.
2. Refuse (print why, exit 3) if paused, if the grant is spent or expired, or if a drift or health alarm is open.
3. Split the grant's remaining budget across tracks by `policy.json: split` (default roster 45%, family 35%,
   confirm and panel-advance 12%, anchors and judges 8%); a track with nothing to run lends its share.
4. Within the track, list open units in priority order: units of nearly finished campaigns first, then by the
   adaptive rules (3.3 for which draw, 3.4 for which roster, the generation manifest for the family).
5. Fit units to the free subagent slots (an 8-seat game needs 8) without putting two unfinished replays of one draw
   in the same batch beyond the limit of 3.3.
6. Append claim rows (TTL 45 minutes), wait 10 seconds, re-read all claim shards, and drop any unit that another
   session claimed earlier (ties broken by timestamp, then session id). Print the surviving units as runner specs.

A claim that expires without a `done` row is simply open again. A unit that fails three times is `blocked` and
listed in `status.md`.

---

### 5.4 Campaign options as built (9 Dec)

The built `sim/gym/cli.ts` reads a simpler campaign file than 5.2 sketches:

| Field | Default | Meaning |
| --- | --- | --- |
| `rosters`, `later`, `draws` | | rosters to play (`later` only once the first list is settled or claimed), draws per roster |
| `members`, `models` | | family members (`gym/family/players/`) and models the seats are drawn from |
| `seating` | `distinct` | members without replacement within a game (refilled past 8 seats), model drawn per seat; `random` draws each seat from members x models |
| `order`, `perBatch` | `depth`, 4 | depth-first or breadth-first replays (3.3), replays of one draw per batch |
| `night` | `random` | `random`: deal + random-target night is the draw; `played`: seats play the night, the deal is the draw |
| `seeds` | campaign id | seed namespace of the draws; set it to an earlier campaign's id to keep replaying its draws |
| `imported` | false | a campaign that only names imported games (`cli.ts import`); `next` queues nothing for it |

A player experiment is a campaign like any other: restrict `members` (for instance a candidate, its parent and the
anchor) and the roster list, and its games still count for the rosters. A roster experiment seats the whole family
and still rates them. Rosters with identical deck and rules are pooled through `sameAs` in `gym/rosters/<id>.json`
(`rec5` = `LP5`, `rec6` = `PY6`, `rec7` = `P7` on 9 Dec).

## 6. The roster track

### 6.1 Search space

Deck multiset, centre size, rule settings, night order, and new characters. Candidate rosters come from
`docs/research/roster-candidates.json` (imported by `gym import-candidates`), from `theory` units, and from mutation
of rosters already at `estimate` or better: swap one card for another of the same team, swap a centre-heavy card
for an information card, change the centre size, toggle one rule, add a third team.

### 6.2 The funnel

| Stage | Entry | Work | Exit |
| --- | --- | --- | --- |
| `proposed` | any source | L0 static checks; exact deal classes and `absentShare` | fails validation, or `absentShare` above policy (default 0.35): `rejected` |
| `predicted` | passed L0 | L0p: prediction rows with falsifier | queue order = predicted `Q`, discounted by the author's calibration |
| `probe` | top of queue | 6 harvested draws, quick rule | fewer than 2 of 6 draws show two different winners: `shelved`. Otherwise on |
| `estimate` | passed probe | adaptive allocation (3.4) | interval on `Q` below the current best: `shelved`; `liveShare >= 0.5` with lower bound `>= 0.3` and guards not violated: on |
| `confirm` | passed estimate | fresh draws, falsifier, guards, judges | pass: `champion`. Fail: back to `estimate` with the confirm draws added |
| `champion` | passed confirm | proposed as a built-in preset by PR; replayed at each panel advance | |

`shelved` is not `rejected`: a shelved roster can be mutated, and re-probed after a panel advance.

### 6.3 Reducing lopsided draws on purpose

`lopsidedShare` is the owner's explicit target, so the gym does more than measure it. After `estimate`, a `theory`
unit reads the lopsided draws of a roster (deal class, night events, who won and how, from the raw runs) and names
the **cause** in one of a fixed list: a team absent at dawn; an information role confirmed beyond doubt; a wolf card
alone with no cover claim available; a swap that leaves a team unaware it changed sides; a third team that cannot be
voted for or against. Each cause maps to mutation operators (change the centre size, add a second claimant of the
same information, add a cover card, add a role that reveals movement, change a rule). The mutated roster enters at
`proposed` with `basedOn` set and a prediction of how much `lopsidedShare` falls. This is the loop that turns "this
roster has 40% lopsided draws" into a better roster instead of a discarded one.

### 6.4 New characters

Roles are data (`shared/roles.ts`: a role references night actions built from primitive effects), which gives two
tiers of invention:

- **Tier A, data only**: a new combination of existing effects, tags, vote modifiers and win rules. A theorist
  writes `gym/roles/<roleId>.json` (the role entry, card text, the tension it is meant to create, the rosters it
  should be tried in, a prediction). `sim/gym/roles.ts` validates it and generates an entry in an
  `EXPERIMENTAL_ROLES` list that `shared/roles.ts` includes with `library: "experimental"`: dealable on play-test
  tables and in the sim, hidden from the deck builder and the gallery. Adding experimental roles is one PR per batch,
  **merged between runs, never while games are in flight** (the local backend should hot-reload on changes to `shared/`, but on 22 Nov an edit to `shared/roles.ts` was not picked up: touch a file under `convex/` and wait for "Convex functions ready"; see CR-23).
  It does not bump the harness epoch, because existing rosters do not contain the new roles.
- **Tier B, needs the engine**: a new primitive effect, win rule or day power. Written up as a change request
  (`docs/research/change-requests.md`) with `engineNeeds`, built in an ordinary feature thread with tests, and it
  **does** bump the harness epoch if it touches shared resolution code.

A character is evaluated by **paired rosters**: a host roster with and without it (one card swapped), both through
the funnel on the same stamp. Its value is the change in `Q` and in `lopsidedShare`, in at least two different host
rosters. A character that helps in two hosts is proposed for the extended library by PR; the session report lists
every such proposal.

### 6.5 Guards against optimising the wrong thing

- `Q` can be gamed by noise: a roster where votes are coin flips has every draw "live". Hence the charter's
  instruments at `confirm` (judges' noise at most 1.5 on average, path-dependence at least 2, vote concentration in
  the target band) and the invalid-game rule.
- A roster is scored at one table size. Champions are per player count.
- Human play differs from AI play. Champions are "good with the reference panel"; the built-in preset PR says so and
  cites the stamp.

---

## 7. Budget, pausing and resuming

### 7.1 What can and cannot be metered

Nobody inside a cloud thread can read the weekly quota meter, and seats played by subagents report no dollar cost
(`sim/budget.ts` records 0 for the file, queue, seat and agent brains). So the gym meters **tokens it can count** and
converts with a calibration that the owner corrects.

- **Counted**: for every game, the total tokens of each seat subagent as reported to the orchestrating thread when
  the subagent returns, passed to `gym record --tokens seat0=..,seat1=..`. For L1, theory and judge units, the same.
  Where a count is missing, the fold substitutes the running median for that unit kind and seat count and flags the
  row `estimated`.
- **Overhead**: the orchestrating thread's own usage is not visible to it. A factor (`policy.json: overhead`,
  default 1.25) is applied to counted tokens.
- **Calibration**: `tokensPerPercent`, the counted tokens that correspond to 1% of the weekly limit. Initial value
  is a deliberately low guess, so the first sessions under-spend. The owner improves it by giving the usage
  percentage shown in Claude's settings at the start and end of a session (`gym calibrate --start 31 --end 52`);
  the fold then sets `tokensPerPercent` to the median over calibrated sessions. Until three sessions have been
  calibrated, the gym stops at 70% of what the calibration says a grant allows.
- `sim/budget.ts` stays as it is for the `claude -p` brain, and its dollar figures are also written as spend rows,
  so both kinds of run land in one meter.

### 7.2 Grants

The gym spends only against a **grant**: a control row `{ action: "grant", percent, hours, expires, tracks?, by }`
written when the owner says, for example, "spend 20% over the next 3 hours". A grant ends at the earliest of: its
budget (after overhead and safety factor), its wall-clock end, the weekly reset (Thursday 01:00 Sydney), a pause,
or any rate-limit or usage-limit signal from any tool, which also writes an alarm and pauses every thread. No grant,
no games: `gym next` exits 3.

Pacing: to use a grant evenly, `gym next` compares spend so far with elapsed time and tells the coordinator how many
worker threads the remaining budget can keep busy (one thread runs 20 seat subagents: four 5-seat games, three
6-seat, two 7 or 8-seat). No game is started that cannot finish before the grant ends (its timers plus a margin).

### 7.3 Starting, pausing, resuming

**Start** (owner says "run the gym with X% for H hours" in the project chat):

1. The coordinator starts one **lead** thread and as many **worker** threads as pacing suggests, each with the
   standard brief in `gym/README.md`.
2. The lead writes the grant row, runs `gym sync`, `gym fold`, `gym status`.
3. Every thread: start a local anonymous Convex backend, `npx convex env set AUTH_DEV_BYPASS 1`, `npx tsx
   sim/smoke.ts`, `gym doctor` (checks `HARNESS_EPOCH` against the last ledger stamp, that develop is at the sha it
   expects, that `$GYM_HOME` is writable).
4. Loop: `gym next --slots 20` → start the runners → launch **all** seat subagents of the batch in one message →
   when they return, `gym record` each game (ledger row, spend row, raw run archived, claim `done`) → repeat.
5. The lead alone handles theory units, campaign creation, alarms, and the checkpoint.

**Pause** happens when the grant ends, when the owner says stop (any thread appends `pause`), or on an alarm. Every
thread checks before starting a batch, so a pause takes effect within one game length. Games in flight are allowed
to finish and are recorded; if a thread dies instead, its claims expire and the units reopen. **Nothing else needs
saving.**

**Checkpoint** (the lead, at every pause and at least hourly): `gym sync` → `gym fold` → copy the ledger snapshot,
auto-created campaigns and derived files into the repo → PR → merge to develop (documentation and data only, never
while the lead's own games are in flight) → write `$GYM_HOME/sessions/<session>.md` (what ran, spend against the
grant, verdicts, proposals awaiting the owner, calibration request) → update the pointer in project memory.

**Resume** is the same as start. There is no "restore" step: a new thread with an empty container clones develop,
points at `$GYM_HOME`, syncs, folds, and `gym next` hands out exactly the units that are still open. If
`HARNESS_EPOCH` or the reference panel changed since the last session, `gym doctor` says so and the fold starts the
new stamp at zero games, while keeping the draw bank, the roster stages as priors for the queue, and the family
archive.

### 7.4 Run-to-exhaustion grants and the hard cutoff

The owner's preferred way to stop, when quota would otherwise expire at the reset, is to **run out** (direction of
9 Dec). A grant may therefore say `{ "mode": "exhaust", "noNewAfter": "<time>", "windDownBy": "<time>" }` instead
of a percentage:

- **No token budget applies.** Spend rows are still written (they are what calibrates `tokensPerPercent`: a session
  that runs from a known percentage to exhaustion is the best calibration point there is).
- **Ramp density.** Start with what is already proven (one thread, 20 seat subagents). Every 20 minutes without a
  limit signal or a rise in the invalid-game rate, the coordinator adds worker threads (1, 2, 4, 6, ...). If the
  invalid-game rate of the last batch passes 15% (seats timing out under load), stop adding and drop one thread.
- **Tiers.** Seats may be Opus or Sonnet; the tier is part of the player and therefore of the panel
  (`anchor@v2-opus`, `anchor@v2-sonnet`, or a declared mix). Rows from different panels are never pooled, so decide
  the panel per campaign, not per game.
- **A limit signal is the normal end**, not an alarm: the thread that sees it appends `pause` with reason
  `exhausted`, every thread stops starting games, games whose seats can no longer answer are recorded `valid: false`.
  Each thread, if it can still act, runs `gym sync`; the ledger rows already on the shared folder are safe either way.
- **`noNewAfter` is absolute.** `gym next` exits 3 from that moment, whatever is in the queue, and also refuses any
  game that could not finish before `windDownBy` (dusk + day + vote + 2 minutes). At `windDownBy` runners still
  alive are stopped and their games recorded invalid.
- **After the reset**, one thread only, and no games: `gym sync`, `gym fold`, `gym status`, the checkpoint PR, and
  a short written reflection on the results (what the posteriors say, what the predictions got wrong, what to run
  first next time). Then stop. The next grant resumes from the ledger.

For the night of 9 Dec: `noNewAfter` = Thursday 10 Dec 01:00 Sydney (14:00 UTC), `windDownBy` = 01:20 Sydney.
If the gym CLI is not finished when games start, the same rules hold by hand: write games with the existing runner,
keep `game.json` and `requests.jsonl` per game under `$GYM_HOME/runs/<session>/`, and import them into the ledger
afterwards (`gym import-runs`); each game must record its panel, deal seed, night seed and plans to be importable.

### 7.5 What is deliberately not automated

- Advancing the reference panel, bumping the harness epoch, and changing `policy.json` thresholds are reviewed
  changes in the repo.
- Changing a built-in preset or moving a character into the player-visible library is proposed by PR and listed in
  the session report.
- The gym never touches the production or dev deployment: it only ever talks to the local backend in its own
  container (unset `CONVEX_DEV_DEPLOY_KEY` before starting it).

---

## 8. What the two tracks share

| Piece | Roster track uses it for | Family track uses it for |
| --- | --- | --- |
| Runner (`sim/ai-runner.ts`, subagent seats) with per-seat `players` | every seat = reference panel | candidate, parent and panel seated per unit |
| Draw bank | measuring `P(live)` per draw | test positions (live draws only), pairing |
| Ledger game rows | draw posteriors, `liveShare` | skill model, descriptors, archive |
| L1 re-ask | not used | first gate for decision-level changes |
| Stamp | pooling boundary | the same boundary; defines what "the panel" was |
| Sequential stopping | per draw | per comparison |
| Predictions and scoring | theorists' roster forecasts | predicted effect of each mutation |
| Post-mortem miner (`theory` units over raw runs) | causes of lopsided draws → roster mutations | causes of lost games → player mutations |
| Budget, grants, claims, fold, status | identical | identical |
| Joint fit (`sim/gym/joint.ts`) | roster and draw terms, players held at the family mean | member and model terms, roster and draw held fixed |

The one-way dependencies are explicit: the family track needs live draws (from the roster track); the roster track
needs a panel (from the family track, at deliberate advances). Neither blocks the other within a session.

---

## 9. Changes to existing code (for the build thread)

1. `sim/ai-runner.ts`: `GameSpec.players` (`{ seat: playerId }`) and per-seat request building (shared core, table
   digest, individual layer last, so the cached prefix is shared); `--harvest` (capture plans into a draw row);
   write a ledger game row via `sim/gym/ledger.ts`; set `valid`; take the game id and unit from the spec.
2. `convex/ai.ts` / `shared/ai.ts`: accept a per-seat player spec in `/ai/turns` beside today's table-wide
   `heuristics`; report `leans` per seat in the result.
3. `sim/gym/`: `cli.ts` (sync, fold, status, next, record, doctor, calibrate, pause, resume, checkpoint,
   import-candidates, l1 build, l1 score), `ledger.ts` (append, read all shards, union), `fold.ts` (pure),
   `stats.ts` (Dirichlet posterior, bootstrap, Thompson pick; fixed seeds), `plan.ts`, `epoch.ts`, `roles.ts`.
4. `sim/cf-build.ts` and `sim/cf-score.py` become `gym l1` (any decision kind, arms = player specs, rows not files).
5. `shared/roles.ts`: the `experimental` library and the generated `EXPERIMENTAL_ROLES` include.
6. `gym/README.md`: the runbook and the standard thread briefs (lead, worker, seat subagent; the seat brief is
   today's `sim/ai/seat-agent-prompt.md`).
7. Tests (`tests/gym.test.ts`): fold determinism; union idempotence; claim tie-break; stop rule against the count
   table in 3.3; a fake-brain end-to-end run of probe → estimate on two tiny rosters, paused and resumed mid-way with
   a different session id, ending with the same `state.json` as an uninterrupted run.

Build order that gives a usable gym earliest: ledger + fold + status → harvest and replay with ledger rows → `next`
with claims and the stop rule → grants and spend → roster funnel stages → L1 → per-seat players → family
generations → experimental roles.

## 10. Open questions

- **`tokensPerPercent`** is unknown until the owner reports usage percentages around a session; the first sessions
  run conservatively.
- **Subagent token counts**: if the orchestrating thread cannot see a seat subagent's usage, every row is
  `estimated` from seat-turn counts and the 9 Dec measurement (about 80k tokens per seat per 5-seat game), and
  calibration absorbs the error.
- **Night plans as part of the draw** means a new panel may plan differently, so the natural draw distribution
  shifts at a panel advance. The drift check replays old draws; fresh harvests under the new panel are what the new
  stamp's `liveShare` is finally based on.
- **Three-team rosters** need more replays per draw than the budget allows for per-draw classification; their
  conclusions rest on the roster-level estimate. The fitted prior of 2.1 would help most here.
