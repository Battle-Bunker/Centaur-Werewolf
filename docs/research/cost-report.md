# Why the 22 November simulation batch was so expensive, and how to make the next one cheap

Written 30 Nov 2026 from the code, the result files and the raw run directories in this container. No games and no
`claude -p` calls were run for this report. Dollar figures are the `claude` CLI's own list-price figures
(`total_cost_usd`, `costBasis: "list"`) unless stated. "Measured" means computed from per-request usage in the
transcripts; "inference" means reasoned from the code or from partial data.

## The main causes, largest first

1. **Too many games in total, run in parallel with no global cap.** About 395 all-Opus games were played by eight
   game-running agents at once: the hub subagent in this container, plus seven cloud sessions (5p, 6p, 7p, 8p, and later
   8b, 6b and confirm). Each session had its own dollar budget of $250-450, and each spent it ("if budget allows").
   The coordinator planned "80-120 games, $500-900" at 10:16 UTC. It then planned "up to roughly $1,200 tonight across
   the four sessions", and later added three more sessions with fresh budgets ($300, $280, about $450). Nobody held a
   running total against the account's weekly limit. The limit was hit at 14:01 UTC. The final ranking rests mainly
   on 81 games (the top three rosters). About 150 games belong to rosters that appear anywhere in the final table.
2. **Every message is paid for by every seat.** Each player waits with `room_wait` until anything changes in the
   chat. Each wake-up is a full model turn that re-reads that seat's whole conversation, then usually a second turn to
   call `room_view`. A game's cost therefore grows with messages x seats. A regression over the hub's 89 games fits
   **cost = $0.0136 x (day messages x seats) + $0.024 x seats + $0.76** (R² = 0.88). The messages x seats term is
   about three quarters of a typical game's cost. The prompt requires **at least five messages per player**
   (`sim/arena-player.md`, step 4), so a game averages 30-48 day messages.
3. **The state view is large and re-sent in full on every look.** The agents mostly did use
   `room_view {compact, chatSince}`, but a compact view still averages about 5,300 characters (about 2,200 tokens). It
   repeats boilerplate on every call: the untrusted-data notice, the connection note, the seating sentence, the
   play-test note, the full player list, the day note, and your own card's rule text. Typically only 2 or 3 new chat
   lines (about 600 characters) are actually new. Measured: **room_view output is 35% of player cost** ($0.22 per
   seat). Each view is written to the cache once and then re-read on every later turn.
4. **One-hour cache writes on every turn.** All 28.1 M cache-creation tokens written by players were 1-hour TTL
   writes, priced at 2x base input ($8/M for Opus, against $5/M for 5-minute writes). **Cache writes are 51% of player
   cost.** Turns are never more than about 25 s apart, so a 5-minute TTL would serve just as well. The interactive
   orchestrator sessions in this container used 5-minute writes, and the `claude -p` players used 1-hour writes. I could
   not verify why (inference: something in the scrubbed `ENV_KEEP` environment or in print mode selects it).
5. **Fixed per-seat overhead that is not shared across seats.** The `rules_read` result (about 15,600 characters,
   about 5,800 tokens) covers every card in the game, not just the deck in play. It arrives after the seat-specific
   first message, so every seat pays to write it to the cache and then re-reads it on about 30 turns: **14% of cost**.
   The system prompt plus 27 tool schemas (about 7,300 tokens) are cached across seats correctly, but are still
   re-read on every turn: **7%**. Twelve of the 27 tools are irrelevant to a player (`setup_*`, `room_addBot`,
   `room_rename`, `game_playAgain` and so on).
6. **Output and thinking at Opus prices.** Players run Opus at `--effort medium`. Output tokens are 24.5% of cost, and
   38% of output tokens are thinking. The 15-field structured debrief at the end of a 45k-token context costs a
   further **9%**.
7. **Fixed replay counts with no stopping rule.** Fixed scenarios were replayed 5 times, or 10 for some. Stopping a
   scenario as soon as a second winner appears, or after 3 identical results, would have needed 100 of the 167 fixed
   replays in the hub, 6p and 7p data (**40% fewer**).
8. **Smaller items:** judges and taggers (about 6% of the hub's spend); orchestrator overhead (the hub subagent ran
   with a median context of 460k tokens per turn, roughly +14% on top of its players, and none of it is in the
   $1,740); idle wake-ups when `room_wait` times out (6.6%). Retries and relaunches were **not** a cause: every seat
   ran in one segment and none was killed.

Taken together, the harness changes alone (points 3-6) cut the simulated per-game cost by about half without changing
the game. Halving the message volume, using cheaper models for triage and stopping replays early multiply on top of
that.

## Evidence

### Data used

- `sim/runs/` (git-ignored, present here): 148 tables with per-seat `agents.json` and full stream transcripts. The 22
  Nov games in this container are the hub's `research/*` (89 games, 504 Opus seats, $312.7) plus `round2` (26 games,
  $98.0, mixed Opus and Sonnet) and `round2-mechanics` (6 games, $5.45, Sonnet): 121 games, 686 seats, $416. Earlier
  pilots and `round1` (Sonnet) are excluded from the per-seat numbers below.
- The cloud sessions' games are not here. For those, only their self-reports exist (`overnight-summary.md` and `.json`,
  `results/players-*-log.md`, `results/*.json`).
- This container's own Claude Code transcripts (`~/.claude/projects/...`): the coordinator and its subagents.

### Implied prices (fitted exactly from 597 Opus seats and 234 Sonnet seats)

| Model | Input | Output | Cache read | Cache write (1 h) |
| --- | --- | --- | --- | --- |
| Opus (claude-opus-5-5) | $4/M | $20/M | $0.20/M | $8/M |
| Sonnet (claude-sonnet-5-5) | $2/M | $10/M | $0.10/M | $4/M |

A least-squares fit of `total_cost_usd` on the four token counts reproduces every seat's cost to within 1e-15. Sonnet
is exactly half of Opus per token.

### One seat, on average (hub, 504 Opus seats, 89 games)

| Measure | Mean per seat |
| --- | --- |
| Cost | $0.62 (median $0.61) |
| Model requests (turns) | 31 |
| Tool calls | 30: room_wait 14.4, room_view 9.9, chat_send 5.7, day_vote 1.0, debrief 1.0, rules_read 1.0, day_ready 0.8, night_planStep 0.4 |
| Uncached input tokens | 51 |
| Output tokens | 7,590 (38% thinking) |
| Cache-read tokens | 771,000 |
| Cache-write tokens | 39,300 (all 1-hour TTL) |
| Context at first request | about 8,000 (7,270 of it a cache hit on the shared system prompt and tools) |
| Context at last request | about 47,000 median (max 124,000) |

Cost split for the hub: cache writes 50.7%, cache reads 24.8%, output 24.5%, uncached input 0.0%.

Context grows roughly linearly with turns: the median context was 8k at request 1, 19k at request 2 (after the rules
and the first full view), 27k at request 11, 33k at request 16 and 38k at request 21. Each turn re-reads everything
before it. The conversation is never trimmed or summarised.

### Where the player dollars went, by content (hub, measured attribution, total $312.8)

Each piece of content was attributed its one-off cache write plus every later re-read. Tool-result tokens were
estimated from characters with a per-tool tokens-per-character ratio fitted from the cache-write deltas. The total
reproduces the actual $312.8.

| Content | Written (M tok) | Re-read (M tok) | Cost | Share | Per seat |
| --- | --- | --- | --- | --- | --- |
| room_view results (state polls) | 10.5 | 124.9 | $109.0 | 34.8% | $0.216 |
| Output generation (text, thinking, tool calls) | - | - | $76.5 | 24.5% | $0.152 |
| Earlier assistant turns carried in context | 4.8 | 56.9 | $49.5 | 15.8% | $0.098 |
| rules_read text | 3.4 | 80.1 | $43.4 | 13.9% | $0.086 |
| System prompt + 27 tool schemas | 0.2 | 109.4 | $23.2 | 7.4% | $0.046 |
| First user message | 0.5 | 11.5 | $6.0 | 1.9% | $0.012 |
| Other tool results (chat_send, vote acknowledgements and so on) | 0.4 | 4.0 | $3.8 | 1.2% | $0.008 |
| room_wait results | 0.1 | 1.8 | $1.5 | 0.5% | $0.003 |

Fixed overhead (system prompt, tool schemas, rules text) is about **21%**. The state and chat machinery (views plus
carried turns) is about **50%**. The model's own generation is about **25%**.

### By request kind and by phase (all 686 seats of 22 Nov in this container)

| Request kind | Requests | Share of requests | Share of cost |
| --- | --- | --- | --- |
| Poll only (room_wait and/or room_view, no action) | 14,111 | 69% | 49% |
| Action (chat, vote, ready, night plan) | 4,944 | 24% | 40% |
| Debrief (StructuredOutput) | 689 | 3% | 9% |
| Rules and first look | 661 | 3% | 2% |

| Phase | Requests | Share of cost |
| --- | --- | --- |
| Before day (lobby, night) | 3,768 | 18% |
| Day (discussion) | 14,261 | 67% |
| Vote | 1,050 | 4% |
| After the end (result read and debrief) | 1,326 | 11% |

Waiting:

- 9,865 room_waits were issued. 7,223 returned "changed" and 2,642 (27%) timed out with nothing new; the requests
  that followed a timeout cost 6.6% of the total.
- Agents did use the filters (`until: chat` 3,049 times, `phase` 1,912, `any` 76) and almost always passed `version`.
  The waste is not careless polling. It is that every chat line from anyone wakes every other seat for one or two
  full-context turns.
- The shim's 1-second `room_view` polling and the runner's 3-second watcher cost no tokens. They are server-side
  HTTP calls.

Discussion timers are not the driver. Discussions ended by "everyone ready" after a mean of 87 s (5 players) to
117 s (8 players), well inside the 240 s timer. What sets the length is the five-message floor.

### Scaling with table size (hub)

| Seats | Games | Day messages | Model turns per game | Cost per game | Cost per seat |
| --- | --- | --- | --- | --- | --- |
| 5 | 43 | 29.7 | 154 | $2.92 | $0.58 |
| 6 | 35 | 35.1 | 181 | $3.69 | $0.62 |
| 7 | 9 | 42.1 | 233 | $5.04 | $0.72 |
| 8 | 2 | 48.5 | 287 | $6.25 | $0.78 |

Cost per seat rises with table size, because more seats mean more messages and therefore more wake-ups for everyone.

### Prompt caching

- **Across seats: effective for the shared prefix.** 657 of 686 seats got a cache hit of about 7.3k tokens on their
  first request (system prompt plus tool schemas). The ordering is right: the static system prompt comes first and
  the seat-specific first message after it.
- **Not shared: the rules text.** It is identical for every seat at a table, but it arrives as a tool result after
  the seat-specific message, so 504 seats each wrote it to the cache separately (3.4M tokens).
- **Within a seat: effective.** Uncached input is about 50 tokens per seat, so nearly every turn hits the cache. The
  price paid is the 1-hour TTL premium on every incremental write.
- **Across games: nothing is shared beyond the system prompt and tools**, because each table has its own deck and
  rules text.

### Judges and taggers

`sim/research/judge.ts` makes two Opus calls per game; the strategy taggers (`strategies-*.ts`) make one Opus call.

| Item (hub, 89 games) | Calls | Cost | Per call |
| --- | --- | --- | --- |
| Judges | 178 | $11.77 | $0.066 |
| Strategy taggers | 89 | $8.25 | $0.093 |
| Players | 504 seats | $312.7 | $0.62 |

Judges and taggers come to about 6% of the hub's spend, and $10-17 per session elsewhere. They are not a primary
cause.

### Structural multipliers outside a single game

Spend as each session reported it (from `overnight-summary.md` at 13:40, the session logs and the coordinator's
transcript):

| Session | Games | Reported spend | Budget it was given |
| --- | --- | --- | --- |
| Hub (research-lead subagent, this container) | 89 | $323 | about $300, then +$120, then +$60 |
| 5 players | 81 | $236-245 | $250 |
| 6 players | 73 | $277 | $280 |
| 7 players | 57 | $296 | about $320 |
| 8 players (round 1) | 63 | $334 | $250-350 |
| 8 players round 2, 6 players round 2, confirm | about 30 by 14:01 | about $270 (inferred from the $1,740 total) | $300, $280, about $450 |
| Earlier in this container: round 1 (Sonnet), round 2, mechanics probe | 48 | about $132 | - |
| Build session and app-UI session (no games) | 0 | about $51 | - |

Multipliers within those totals:

- **Seats x replays x scenarios.** A fixed scenario is 5 replays of 5-8 Opus seats, which is 25-40 player sessions
  for one data point ("talk-live or not"). A roster with 2-3 scenarios plus natural deals took 15-40 games.
- **Exploratory games versus games behind the conclusions.**
  - The three recommended rosters rest on 81 games (Little Pyre 26, PY6 41, K7 14). All rows of the final table
    together cover about 150 games.
  - The other roughly 60% of games tested rosters that were rejected or superseded, or ran under rules changed later
    in the day. Examples: the opening-statements fix, the Gleaner leak ("any Gleaner game before this fix is
    contaminated"), the Hush harness bug (7-player G7 games affected) and the evidence amendment.
  - Some exploration is necessary. The point is that most of it ran at full all-Opus, 5-replay price.
- **Failed or discarded games.** Few whole games were thrown away: verification and setup games marked "not
  counted", plus contaminated Gleaner and Hush games. The larger waste is games invalidated by rule and harness
  changes made while other sessions were still running.
- **Parallelism.**
  - At concurrency 3 per session, eight game runners mean roughly 24 tables and 120-150 `claude` processes at once.
  - Each session saw only its own spend. The coordinator relayed totals by hand, and when one session finished it
    started a new one with a fresh budget.
- **No hard stop anywhere.**
  - `sim/arena.ts` passes no `--max-budget-usd`. The CLI supports it in print mode.
  - The runner has no turn or message cap and no batch budget. Its only limits are wall-clock: per-table time budget,
    `DEBRIEF_MAX` 180 s and `RELAUNCHES` 2.
  - The relaunch path was never used (all 831 seats ran in one segment, none killed), so retries did not add cost.
- **Orchestrator overhead.** This is not in any reported dollar figure. Measured from this container's transcripts,
  priced as Opus list. Output is undercounted, so treat these as minimums.

| Orchestrator | Requests | Median context per turn | Tokens processed | Est. cost |
| --- | --- | --- | --- | --- |
| Hub subagent "Research lead" (10:34-14:01) | 280 | 460k | 126M (123M cache read) | about $45 |
| "Tournament lead" subagent (round 1 and 2) | 123 | 227k | 28M | about $17 |
| Coordinator main session (another model; price not in the data) | 402 on 22 Nov | 565k | 206M | unknown |

- The hub also had 5 cache expiries while waiting on games: 5-minute TTL, each re-writing 0.36-0.59M tokens.
- The seven cloud sessions' own transcripts are not here. If each was like the hub (inference), they add roughly
  $30-50 each.

## What the dollar figures mean for the subscription quota

What the repo shows:

- The players ran with `apiKeySource: "none"`, meaning no API key. They authenticated through the container's
  account connection, so they drew on the subscription's usage, not an API bill.
- Every dollar figure in the repo is the CLI's list-price estimate (`costBasis: "list"`), summed by `arena.ts` into
  `agents.json`.
- The account hit "You've hit your weekly limit · resets Nov 25, 2pm (UTC)" at 14:01 UTC on 22 Nov. The hub subagent
  died mid-task on a 429.

What I cannot determine from the repo:

- the plan's weekly allowance;
- how list-price dollars convert into quota consumption, and in particular whether cache reads and 1-hour cache
  writes count toward quota in the same proportion as in the list price;
- the usage of the seven cloud sessions themselves and of the coordinator (another model, price not in the data);
- whether the $1,740 total includes judges for every session (most sessions say it does).

What follows anyway:

- The roughly $1,740 of player and judge spend is a lower bound on what consumed the quota. Orchestrator usage came
  on top: at least $60 measured in this container, probably several hundred more across the cloud sessions
  (inference).
- Because the conversion is unknown, a future batch should calibrate it. Note the account's usage meter before and
  after a small pilot of known list-price cost, and set budgets in quota percent, not dollars.

## Recommendations, ranked

Savings are against the 22 Nov per-game cost (about $3.50 for an average 5.7-seat Opus game). The harness rows (3-8)
are counterfactual recomputations over the hub's actual 504 transcripts: the same requests with the changed content
sizes and prices. The other rows are estimates.

| # | Change | Estimated saving | Effect on the evidence |
| --- | --- | --- | --- |
| 1 | **One budget for everything.** A batch-level meter in `arena.ts` that sums each seat's `result.total_cost_usd` live and stops launching tables at the cap. `--max-budget-usd` per seat (about 2x expected, e.g. $1.50 Opus). One game runner at a time, no parallel sessions with private budgets. Calibrate dollars to quota on a pilot. | Caps the total. A $400 cap on 22 Nov would have stopped at about a quarter of the spend, with the lockout avoided. | None |
| 2 | **Triage ladder.** Theory first, then 1-2 cheap-model games per candidate (Sonnet is exactly half per token; round-1 Sonnet games ran about $1.16 against $3-4 Opus), then Opus fixed replays only for finalists. Use cheap models for every setup, verification, harness-check and smoke game. | About 40% if 80% of games move to Sonnet. More with Haiku (its price is not in this data). | The charter requires all-Opus evidence. Cheap-model games are triage only and must never be cited as results. Bluffing depth and theory of mind are model-dependent, so a roster that is talk-dead under Sonnet may still be talk-live under Opus. Confirm on Opus before rejecting a strong candidate. |
| 3 | **Fewer, denser messages.** Replace "post at least five messages" with "at most 3-4 messages". Better still, structured rounds: each seat speaks once per round in seat order, then wakes once per round, not once per message. | About 37% for half the messages (from the fitted cost model). More with rounds. | Changes the game being measured (talk volume). Run a small Opus A/B on one known talk-live scenario before adopting. Human tables probably talk less than 30-48 messages in 2 minutes (inference). |
| 4 | **Lean delta view.** `room_view {compact}` returns only what changed: new chat lines, phase and timer, ready and vote lists as seat numbers. Drop the repeated notice, connection note, seating sentence, play-test note, own-card rule text and full player list. | 23% (simulated: view result capped at the chat delta plus 250 tokens). | None (same information) |
| 5 | **5-minute cache TTL for players.** Find what makes print-mode players write 1-hour cache: compare the env and flags with the interactive sessions, which used 5-minute writes. | 19% of list cost (simulated). Quota effect unknown. | None |
| 6 | **Rules text per deck, shared.** Generate the rules for the deck in play only, and drop night-planning text for fixed-scenario replays. Put it in the system prompt, before the seat-specific message, so all seats of a table read one cached copy. | 11% (simulated: half size, shared). | None |
| 7 | **Debrief only when needed.** Make the 15-field debrief opt-in (e.g. 1 seat in 3, or only on pilot games). Most of its fields can be derived from the result and the chat. | 9% (simulated) | Small: debriefs were diagnostics, not targets |
| 8 | **`room_wait` returns the delta.** When the wait wakes, return the new chat lines and phase in the same result, so one turn replaces a wait turn plus a view turn. | 6% (simulated). Up to 51% with 4-7 combined. | None |
| 9 | **Sequential stopping.** Stop a scenario as soon as two different winners appear (it is talk-live by outcome if the judges agree), or after 3 identical results. Extend to 5 or 10 only for finalists. | 40% of fixed replays (167 to 100 measured on hub, 6p and 7p data) | Weaker on the borderline "talk-dead" verdict (3-0 against 5-0). That verdict was already only counts, not rates. |
| 10 | **Prune the tool list.** Give a player only the tools its seat can use (drop 12 of 27). | About 2% | None |
| 11 | **Lower effort.** Thinking is 38% of output tokens. Try `--effort low` for triage tiers. | Up to about 10% | May weaken play. Do not use for evidence games without an A/B. |
| 12 | **Judges and taggers.** One judge, not two, now that agreement is established (mean absolute difference 0.0-0.5 per scale). Tagger on Sonnet. | About 3-4% | Small. Keep 2 Opus judges on finalist games. |
| 13 | **Orchestrator hygiene.** Run batches from a short-context script or session, not from a 0.5M-token conversation. Do not idle long enough for the cache to expire. Report spend from files, not by relaying through chat. | Roughly the 10-15% orchestration overhead | None |

Combined (inference): rows 4-8 halve the per-game cost (simulated 51%). Halving messages takes that to about a third.
Sequential stopping and a triage ladder then cut the number of Opus games by more than half. The same conclusions
should be reachable for roughly a tenth of the 22 Nov spend.

**What I would do first:** row 1, today, before anything else runs. It is a few lines in `arena.ts` (`--max-budget-usd`
plus a running total that refuses new tables), plus the rule "one runner, one budget, calibrated against the usage
meter". It alone would have prevented the three-day lockout. Then rows 4, 6, 7 and 8 together: harness-only changes
that do not touch what is measured, worth about half the per-game cost. Then row 2 (triage ladder) and row 9
(sequential stopping) as method changes in `charter.md`. Row 3 needs its own small A/B first, because it changes the
game being measured.

## Checklist before starting any simulation batch

1. **Write the question and the stopping rule first.** Which result would change a decision? Use the smallest n that
   can show it, and stop early on a decided outcome.
2. **Estimate the cost up front.** Current harness, Opus list price: about $0.62 per seat at about 34 messages, so
   5p $2.9, 6p $3.7, 7p $5.0 and 8p $6.3 per game. Sonnet is half. Add about 7% for judges and taggers and about 15%
   for orchestration. Batch estimate = games x per-game x 1.22. Re-measure the per-seat figure from the pilot's
   `agents.json` after any harness change.
3. **Run a 1-game pilot.** Use the cheapest model that exercises the code path. Check `agents.json` cost against the
   estimate, and check the account's usage meter before and after to get the dollars-to-quota ratio.
4. **Set the guard.** Per seat `--max-budget-usd` (about 2x expected). Per batch, a hard cap in the runner that stops
   launching tables. Per day, one cap for all sessions combined, stated as a share of the weekly quota (for example at
   most 25% per day). Never launch a second session with its own budget while one is running.
5. **Use the cheapest tier that answers the question.** Theory, then cheap-model games, then Opus only for finalists
   and only for the games that will be cited.
6. **Freeze the rules and harness for the batch.** No merges into `shared/` or `convex/` while games run. Games under
   superseded rules are wasted.
7. **Watch spend while it runs.** Tail the runner log for running cost every few tables, and stop at the cap even if
   "budget allows" more.
8. **Afterwards, record cost per conclusion**, not just cost per game: games that fed a decision against games that
   did not.
