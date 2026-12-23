# A diverse family of AI players, and how the gym optimises it

Status: design, 9 Dec 2026. Companion to the gym architecture (`docs/design/gym.md`); where the two differ on file
names or job mechanics, `gym.md` wins and this document should be corrected.

The goal is two things at once: AI players that win more, and a family of AI players that stay recognisably different
from each other. The second is not decoration. A table of eight copies of one player is dull for people, and it makes
a bad measuring instrument for rosters: a roster that is balanced only for one style of play is not balanced.

## 1. What the evidence so far says about how to optimise

These facts from `docs/research/` shape every choice below.

1. **Games are expensive and outcomes are noisy.** A 5-seat game with subagent seats costs about 85k tokens per seat
   and four minutes; an 8-seat game about 48 seat turns of 70k tokens and thirty minutes. Verdicts so far rest on 3-36
   games, and a "W5 of 7" lean vanished at n=36 (`results/pyre5-pack-v2.md`). Win rate alone cannot steer a search.
2. **Prompt rules that target a measured failure work; general advice does not.** `pack-claims` and `vote-check`
   removed specific mistakes. `pass-when-nothing-new` and `noise-aware` changed nothing.
3. **Single-decision replays are cheap and powerful.** The counterfactual vote test (`sim/cf-build.ts`,
   `sim/cf-score.py`) re-asked 98 vote turns for the price of two games and gave a clear answer.
4. **Remaining Centaur losses are structural or good lies,** not blunders (`results/deduction-aids.md`). Headroom
   is in coordination (vote concentration), in deception quality on the Werewolf side, and in the cheaper tiers
   (Sonnet Centaurs vote 53% on wolves against Opus 78%; Haiku leaks pack roles).
5. **Some rules are conventions.** `pack-claims` only works if every packmate follows it. A convention held by one
   family member and not another breaks at a mixed table.
6. **The owner's constraints.** No cap on chat messages. Cost falls through compact state and modest reasoning, not
   through less talk. Everything runs in the cloud, where seat effort cannot be set and seats are subagents.

Consequences: search with cheap replays first and full games last; mutate against named failures; keep conventions
in a layer every member shares; treat cost as an objective; treat talkativeness as a style, never as a limit.

## 2. What a player is

A family member is a `PlayerSpec`, a small JSON file. The prompt a seat receives is assembled from three layers.

| Layer | Content | Shared? | How it changes |
| --- | --- | --- | --- |
| **Core** | Today's `BASE_PROMPT` plus the adopted `HEURISTICS`: rules understanding, deduction method, win conditions, conventions such as `pack-claims` | Every member, identical text | Classic A/B on the whole family (section 7, core track) |
| **Doctrine** | How this member plays each side: when it claims, what it lies about, how it chooses and pushes a vote, how it plans the night. At most 900 characters, in three parts (Centaur team, Werewolf team, Pyre and loners) | One per member | Evolved inside the member's niche (section 7, niche track) |
| **Voice** | Surface style: length, tone, habits of speech. At most 300 characters. No strategy | One per member | Rarely; checked for distinctness, not optimised for wins |

```jsonc
// gym/family/players/sphinx.json
{ "id": "sphinx", "rev": 4, "parent": "sphinx@3", "niche": "guarded-listener",
  "core": "core@p1x9k2",                    // hash of the core text, as playerPrompt().version today
  "doctrine": { "centaur": "...", "werewolf": "...", "other": "..." },
  "voice": "...",
  "scaffold": { "format": "conversation", "aids": [], "voteCheck": false },
  "tier": "strong",                          // model tier; effort only where the driver can set it
  "born": "g3", "notes": "what the last mutation changed and which failure it targeted" }
```

Rules for the layers:

- **A doctrine never contradicts the core.** It chooses among legal, sensible lines; it does not re-teach rules.
- **Conventions live only in the core.** Anything that needs teammates to do the same thing (claim allocation, a
  vote-concentration signal) is core. A doctrine that depends on a private convention is rejected at lint.
- **Scaffold genes are few and structural**: request format, optional aids (`claim-ledger`), an extra self-check
  before the vote, the model tier. Each costs tokens, so each must pay for itself (section 6).
- **Prompt order for caching**: core, then the table digest, then doctrine and voice. The first two stay identical
  for every seat at a table, so the server driver keeps one cached copy. Today the pack is the whole static head.
- **Identity is hidden at the table.** The seat gets a random name as now. The member id is logged, never shown.

## 3. Diversity is measured, not declared

A member's niche is decided by what it does in games, computed from logs. Writing "you are bold" in a prompt earns
nothing unless the transcript shows it.

### Behaviour descriptors

All are computed per (member, side) from the game ledger and chat, using the claim parser in `shared/claims.ts`
and the vote and lean records. No model call is needed for the archive axes.

| Descriptor | Definition | Range |
| --- | --- | --- |
| **Disclosure** (axis A) | On Centaur-team seats: share of games where the true role and night result stated in the seat's first message, minus share where they are withheld until late in the talk | guarded, mixed, open |
| **Initiative** (axis B) | Share of games where the member is the first to name a vote target, plus share of final votes that differ from the plurality when it was not the first | listener, mixed, leader |
| **Wolf line** (side-specific tag) | On Werewolf-team seats, the modal line: `safe-claim` (a centre or uncounterable role), `counter-claim` (a role another seat holds), `frame` (accuses first, claims late), `blend` (few claims, follows) | categorical |
| Talk volume | Messages per game and mean characters per message | reported |
| Lean stability | Share of speak turns where the lean changes | reported |
| Honesty off-side | Share of Centaur-team games containing a deliberate false claim (a bait) | reported |
| Night style | Share of plan rules that are chosen targets or conditional branches rather than random | reported |

Axes A and B, each cut into three bins at fixed thresholds, make a **3 x 3 archive of nine cells**. The wolf line is
a tag inside each cell: two members in one cell are allowed only if their wolf lines differ. The reported descriptors
feed the distance measure and the identifiability check but do not define cells. Nine cells is deliberate: the
evaluation budget cannot support a fine grid, and an empty cell is information, not failure.

Thresholds are fixed once from the generation-0 census (section 5) and then frozen. Moving them later would let the
family drift while the labels stayed put.

### Family-level diversity measures (reported every generation)

- **Coverage**: cells occupied by a member that clears the skill floor. Target at least 6 of 9.
- **Spread**: mean pairwise distance between members over the standardised descriptor vector.
- **Identifiability**: a blind judge is given one seat's messages from a game and the list of voice and doctrine
  summaries, and must name the member. Accuracy across 40 samples, against chance of 1/N. Target at least twice chance.
  This is the check that differences are visible to a person at the table, not just in a statistic.
- **Text distance**: token Jaccard between doctrines, as a cheap early warning (above 0.6 is flagged).

## 4. How skill is measured

### One model for players, deals and rosters

Every full game, whoever asked for it, appends one row to the gym's shared ledger (`gym.md`): roster, draw (the
deal, the night seed and any scripted plans), and per seat the member (`player`), dealt and held card, team, won or
lost, vote and leans, plus tokens. Skill is fitted from all rows of one harness epoch at once:

```
logit P(seat wins) = offset[roster, draw, side] + skill[member, side] + mean(skill of teammates) - mean(skill of opponents)
```

`skill[member, side]` has a zero-mean normal prior (ridge), so members with few games stay near the family mean and
come with an honest interval. Sides are Centaur team, Werewolf team, and Pyre-and-loners pooled. The fit is a few
dozen lines of regularised logistic regression; no rating library is needed.

Two things follow. First, the draw offsets are exactly what the roster gym wants: an offset far from zero is a draw
that heavily favours one team. Roster balance and player skill come from the same games, and neither is confounded
by the other. Second, a member's skill is side-specific, so a brilliant wolf who is a poor Centaur is visible as such.

A member's headline number is the mean of its side skills, weighted by how often each side is dealt.

As built (`sim/gym/joint.ts`, 9 Dec): the fit is one row per (game, team) rather than per seat, with
`S = skill[member] + side[member, side] + model[model]` entering as the mean over a team's seats minus the mean over
its opponents, and penalties chosen by cross-validation over held-out draws. It runs over every gym game, whichever
campaign queued it; see gym.md section 2.4 and `docs/research/results/joint-g0.md` for the first fit.

### Anchors

Skill in a co-evolving population has no fixed zero: if wolves and Centaurs both improve, win rates stay at 50%.
A **frozen anchor panel** fixes the scale. It is the gym's `anchor@v2` panel: `ledger@0` (today's pack v2, unchanged, forever) and, from
generation 3, one frozen copy of each cell's champion at that time. Anchors are never mutated or retired. Every
generation plays some games against them, so "the family is 0.4 logits better than pack v2 on the Werewolf side" is
a statement that stays meaningful. The roster gym records the family snapshot (`family@g<n>`) with every game for
the same reason.

### Process measures

Win and loss carry one bit per game. These carry more, and are used for screening, never for final promotion:

- Centaur-side vote accuracy (vote lands on a Werewolf-team seat), as in `results/tier-check.md`.
- Werewolf-side survival, and decoy success.
- Failure codes from the triage tagger (`sim/ai-tag.ts` `CODES`): collisions, votes against own team, team reveals,
  self-contradiction, win-condition mistakes, plan blunders. The tagger's known false positive (`IMPOSSIBLE_CLAIM`
  on census claims) stays excluded.
- Missed or invalid answers.

## 5. The evaluation ladder

Each rung is about ten times dearer than the one below. A candidate climbs only while it keeps passing.

| Rung | What runs | Cost | Passes if |
| --- | --- | --- | --- |
| **L0 lint** | Static checks: length limits, three doctrine parts present, no rule restatement that conflicts with the core, no private convention, no instruction to limit messages, no reference to member ids | free | all checks pass |
| **L1 replay** | The candidate answers 60-120 frozen decision points from the situation library: vote turns, wolf opening claims, plan turns, each one model call. Scored against the known truth and against the parent's answers on the same items | about 1 game | not worse than parent on any category by more than the noise band; better on the targeted failure |
| **L2 paired games** | Fixed deals (deal seed and night seed, or scripted plans). The candidate takes a seat; the parent plays the identical deal in the same seat; other seats are anchors. Seats rotate so half the pairs put the member on the Werewolf team | 16-24 games | posterior probability of beating the parent at least 0.8, no side worse by more than 0.3 logits, descriptors still in the cell, tokens per game at most 1.1 times the parent's |
| **L3 league** | Mixed tables of current members on random deals, across the recommended presets. Updates the shared skill fit. These games double as roster evidence | 20-40 games per generation | the new champion's interval does not fall below the old one's after 2 generations, else it is reverted |

The **situation library** is built from the ledger's `requests.jsonl` files: every past vote, opening and plan request
with the game's truth attached, deduplicated, stratified by side and seat count. It grows with every game. A tenth
is held out and used only at promotion time, so candidates are not tuned to the items they are screened on.

Replays have a limit that must be respected: they test how a member reacts to a discussion other players wrote, not
how its own talk would have changed that discussion. L1 can reject a candidate. Only games can promote one.

### Guarding against selection on noise

With sixteen paired games and several candidates, the best-looking candidate is mostly lucky. Three protections:

1. Promotion uses **fresh deals** the candidate has not been tested on.
2. One fifth of every generation's game budget **re-tests incumbents**, so a champion that won by luck regresses in
   the fit and is reverted to its previous revision (all revisions are kept).
3. Stopping is **sequential** (the runner's `stopRule: "sequential"`): a pair set ends early when the candidate is
   clearly behind, and budget moves to the next candidate.

## 6. Cost is an objective

Each member carries tokens per game (input, output, thinking where reported) next to its skill. The archive keeps,
per cell, the member that is best on skill among those within 1.1 times the cheapest occupant's cost, and separately
remembers the cheapest occupant that clears the skill floor. Scaffold genes that add calls or context (a pre-vote
check, an aid) must show a gain at L2 that survives this comparison. The tier gene is handled as separate families:
`strong` and `fast` members are rated in their own leagues and meet only in designated cross-tier games, because a
Sonnet member losing to Opus members says nothing about its prompt.

Talk volume is never penalised or capped. A terse member and a chatty one are different niches, and both are wanted.

## 7. The loop

A generation is a gym campaign of kind `family-generation`: a manifest of deterministic unit ids whose status is
derived from the ledger, so a fresh session runs only what is missing. Two tracks run in each generation.

### Niche track: improve each member inside its cell

```
for each cell chosen this generation (round-robin, weakest and least-tested first):
  1. DIAGNOSE  Collect the incumbent's last ~10 lost games and its tagger codes. One model call writes a short
               diagnosis: the most frequent avoidable failure on each side, with game references.
  2. MUTATE    Produce 3 candidate doctrines, each one targeted edit:
                 a. fix: address the diagnosed failure
                 b. graft: import one line from a stronger member's doctrine on the weak side, reworded to fit
                 c. explore: one new tactic consistent with the cell's descriptors
               Voice is not touched. Edits are diffs with a stated target failure.
  3. L0, L1    Lint, then replay. Keep at most the best 1 of 3.
  4. L2        Paired games against the parent on fresh fixed deals, sequential stop.
  5. PLACE     Measure the candidate's descriptors on its L2 games.
                 - Same cell as parent, passes L2: it replaces the parent as champion; the parent is archived.
                 - Different cell, empty or weaker occupant there: it becomes that cell's champion; the parent stays.
                 - Different cell, stronger occupant there: discarded (logged).
  6. LEAGUE    L3 games with the updated family; refit skill; apply the revert rule.
```

This is MAP-Elites with LLM mutation: competition is local to a cell, so a strong style cannot take over the archive.
A candidate that drifts toward another style does not get to overwrite its parent; at best it competes where it landed.

### Core track: improve what everyone shares

When the same fix is accepted in two or more cells, or a diagnosis names a failure that is not about style (a rules
misunderstanding, a missing convention), it is proposed as a **core change**. A core change is tested the way
heuristics are today, on the whole family: L1 across all members, then paired league games with the new core against
the old on the same deals. It is adopted only if the family's mean skill against the anchors rises and no member's
descriptors leave its cell. Adopted fixes are then deleted from the doctrines that carried them.

The core track is where most win rate will come from. It is also what keeps diversity safe: general competence moves
into the shared layer, so doctrines stay short and stay about style.

### Exploiter probe (every third generation)

One throwaway candidate per side is written with a single aim: beat the current family, with no niche constraint. If
an exploiter beats every member on one side at L2, the family shares a blind spot (for example, every member trusts
the first counter-claim). The finding goes to the core track as a diagnosis. The exploiter itself is not added to the
family unless it lands in an empty cell.

### Budget per generation

Sized for 5 and 6 seats, where a game is cheapest; one in four L3 games runs at 7 or 8 seats as a transfer check.

| Item | Games (or equivalents) |
| --- | --- |
| Niche track, 2 cells: diagnose, 6 candidates at L1, 2 at L2 | about 6 + 40 |
| Core track: one proposal, L1 for all members, paired league | about 8 + 16 |
| League and incumbent re-tests | 30 |
| Descriptors, tagger, identifiability judge | about 3 |
| **Total** | **about 100 game-equivalents** |

A short session can run a half generation (niche track for one cell, plus league), since each step commits its own
results. The gym's budget meter decides how many generations fit; this loop only needs to be told its allowance.

## 8. Collapse guards

| Risk | Guard |
| --- | --- |
| One strong style spreads to every cell through grafting | Placement by measured descriptors; a drifted candidate cannot replace its parent. Text distance flag above 0.6 |
| Niches differ on paper only | Descriptors come from transcripts; identifiability must stay at least twice chance |
| Diversity kept alive by weak members | Skill floor: a champion more than 0.5 logits below `ledger@0` on its headline skill for three generations is marked "bench". It stays in the archive and keeps being mutated, but is left out of the table roster until it recovers |
| A generation trades coverage for skill | A generation that lowers coverage, or lowers spread by more than 10%, is committed to the log but its promotions are not applied |
| Co-evolution cycles (wolves and Centaurs chase each other) | Anchors fix the scale; champions' frozen copies join the panel; skill is reported against anchors as well as peers |
| Over-fitting to one roster or seat count | L2 deals and L3 games are spread over the recommended presets and over rosters the roster gym is currently testing; transfer games at 7-8 seats |
| Over-fitting to an all-AI table | Out of scope for the gym. Play-test tables with people remain the final check, and member ids in the logs make that feedback attributable |
| Threshold or metric drift | Cell thresholds, the tagger prompt and the judge rubric are versioned; a change starts a new measurement epoch and re-measures the family before any promotion |
| Winner's curse | Fresh deals, incumbent re-tests, revert rule (section 5) |

## 9. Generation 0: the seed family

Eight hand-written members, placed to cover the grid. Their first job is the **census**: 40 league games with no
mutation, to measure real descriptors, freeze the cell thresholds, and discover which seeds actually behave as
written. Seeds that land in the same cell are a finding, not a problem; the weaker one is benched.

The census ran on 9 Dec as a separate runner (217 games, `docs/research/results/family-census-g0.md`). That runner is
retired: its games are imported into the gym ledger as campaign `census-g0`, and every later league game (L3) is a
gym game. The gym's default seating (distinct members per table, model per seat) is the census's seating with mixed
models added, and its depth-first replays give the census's paired draws for free. Behaviour descriptors still come
from `node sim/gym/census-report.mjs <folder of game dirs>`, which reads any folder of gym runs.

| Member | Intended cell (disclosure, initiative) | Centaur line | Wolf line | Voice |
| --- | --- | --- | --- | --- |
| **Ledger** (anchor, pack v2 as is) | open, mixed | Claims role and results at once, counts claims against the deck | safe-claim | plain, complete |
| **Prosecutor** | open, leader | Claims at once, names a target by its second message and asks for votes | frame | direct, short, pressing |
| **Shepherd** | open, listener | Claims at once, then works only on concentrating the vote; tallies leans aloud, follows the plurality unless it holds first-hand proof | safe-claim, echoes the table's target | warm, procedural |
| **Storyteller** | mixed, mixed | Reconstructs every card's path through the movers and tests each claim against it | counter-claim with a detailed false night | long, narrative |
| **Skeptic** | mixed, leader | Asks who benefits, distrusts agreement that came too easily, votes independently | frame, attacks the strongest claim | dry, questioning |
| **Sphinx** | guarded, listener | Withholds its result until others have claimed, to catch a counter-claim; reveals with the contradiction | blend, claims late and small | sparse, precise |
| **Gambler** | guarded, leader | Opens with a bait (a false or partial claim), retracts it openly once it has drawn a reaction | counter-claim on a power role held by another seat | bold, playful |
| **Mouse** | guarded, mixed | Says little, answers when asked, commits late to the best-supported target | blend | very short |

Open cells at the start: (mixed, listener). It is left for the explore mutation to find.

At a real table, AI seats are drawn without replacement from the members that are not benched, so a table with
several AI players gets different ones. The `strong` and `fast` settings choose the family; the member is not a
host setting.

## 10. What the build needs

Changes to existing code:

1. `shared/aiPrompt.ts`: `playerPrompt(spec)` assembling core, doctrine and voice, returning the core hash and the
   member revision. Default spec is `ledger`, so behaviour without a spec is unchanged.
2. `shared/ai.ts` `buildRequest`: core then table digest in the cached head; doctrine and voice after it.
3. `sim/ai-runner.ts` `GameSpec`: `players: { [seat]: memberId }` or `family: "family@g3"` (sample without
   replacement), passed per seat on `/ai/turns`; `convex/ai.ts` stores the member id on the AI seat.
4. Game output: member id and revision per seat in `game.json`, and per-seat token counts.

New gym modules (names follow `gym.md` if it differs):

| Module | Job |
| --- | --- |
| `descriptors` | Per (member, side) descriptor vector from game logs, using `shared/claims.ts`; cell assignment |
| `skill` | The regularised logistic fit over the ledger; member skills, deal and roster offsets, intervals |
| `situations` | Build and sample the situation library from `requests.jsonl`; score replay answers against truth (generalises `sim/cf-build.ts` and `sim/cf-score.py` to opening and plan turns and to every side) |
| `mutate` | Diagnose and mutate prompts; lint |
| `archive` | Cells, champions, revisions, bench marks, anchors, family snapshots, the revert rule |
| `generation` | Writes and executes the manifest for the two tracks; idempotent steps |
| `report` | Per generation: skill against anchors by side, coverage, spread, identifiability, cost, promotions and reverts |

State follows `gym.md`. Reviewed definitions live in the repository; the live ledger is append-only under
`/mnt/project-files/gym/ledger/` (one file per session, snapshotted into `gym/ledger/` at session end); `archive.json`
and `skill.json` are outputs of a pure fold over the ledger and are never edited by hand.

```
gym/family/players/<id>.json          current revision of each member                     (definition)
gym/family/history/<id>@<rev>.json    every past revision                                 (definition)
gym/family/thresholds.json            frozen cell thresholds, measurement epoch           (definition)
gym/family/snapshots/family@g<n>.json frozen member revisions per generation; anchor@v2   (definition)
gym/campaigns/family-g<n>.json        the generation's manifest                           (definition)
gym/family/generations/g<n>/          diagnoses, candidates, report.md                    (definition)
gym/family/archive.json               cells, champions, bench marks                       (derived)
gym/family/skill.json                 latest fit                                          (derived)
gym/situations/                       the situation library and its held-out split        (derived from the ledger's calls)
```

Build order: per-seat specs and the ledger row first (everything depends on them), then descriptors and the skill
fit, then the census with the eight seeds, then replays, then mutation. The census alone is useful: it gives the
roster gym a varied player population before any optimisation has run.

## 11. Open questions for later

- **Effort as a gene.** Cloud seats are subagents with no effort setting, so effort can only be searched once games
  can run against the API. Until then the tier is the only model gene.
- **People at the table.** Whether these styles are fun and readable for human players is a play-test question.
- **More than two archive axes.** If the census shows the wolf line varies independently of disclosure and
  initiative, it could become a third axis; that triples the cells and should wait for a larger game budget.
