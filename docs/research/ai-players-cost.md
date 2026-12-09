# AI players: where the money goes, and the conversation format (9 Dec 2026)

Question from the owner: an AI player needs little information and modest reasoning, and table chat is a tiny amount of
text, so why does an 8-seat game cost about $1.80? No message cap: the fix has to come from how each turn is asked.

## Where the tokens went (one-shot format, measured 1 Dec)

From [ai-players/budget.json](ai-players/budget.json) (3,042 player calls) and the pilot table in
[ai-players-budget.md](ai-players-budget.md). Opus at medium effort, called through `claude -p`.

| Turn | Calls (all batches) | $ per call | Input per call | Output per call (of which thinking) |
| --- | --- | --- | --- | --- |
| Plan | 482 | 0.018 | 7.9k cached system + 1.6k chars | 341 (117) |
| Speak | 2,057 | 0.039 | 7.9k cached system + 3.5k chars (up to 6.2k) | 1,258 (897) |
| Vote | 503 | 0.034 | 7.9k cached system + 6.3k chars | 370 (276) |

A speak call priced at Opus 5.5 list ($4 in, $20 out, $0.20 cache read, $5 cache write):

- **Output: about 80%.** About 900 thinking tokens on every speaking turn, plus about 350 visible tokens, most of them
  the seat rewriting its private notes (up to 700 characters) so it can remember them next turn.
- **The re-sent table state: about 15%.** Every turn re-sent the seat block, the whole chat so far and the notes, as
  new input. The vote turn re-sent the entire discussion (6.3k characters) for a one-number answer.
- **The rules and table digest (28k characters, about 7.9k tokens): about 5%.** Already cached, so cheap.
- In the simulations only: `claude -p` added roughly 1-2k tokens of its own per call (cache reads of 9.2k against a
  7.9k system prompt; cache writes of 2.2k against a 1k-token user message). The server driver calls the API directly.

So the chat text is not the cost. The cost is Opus thinking on about 40 speaking turns a game, and re-sending the
state each time.

## The change: one conversation per seat

`shared/ai.ts` `buildRequest({... conversation })`, used by the server driver and by the runner with `--format
conversation` (default for `--brain files`):

- The seat's first turn sends the seat block, the talk so far and the ask. Every later turn sends only the seat block
  if it changed (night results), the table talk since its last turn (not its own messages) and the ask, after the
  seat's own earlier exchanges. Everything before the newest message is a cache read.
- The seat keeps its own memory, so the notes field is gone from the asks and the prompt's memory rule says so.
- The server driver stores each exchange (`aiTurns.sent`, `reply` with thinking blocks unchanged, `seatBlock`) and
  sends a cache breakpoint on the newest message.

Measured user message per turn in 12 games (characters, mean): plan 1.6k (unchanged), speak 1.4-1.7k (was 3.5k),
vote 1.1-1.7k (was 6.3k). Answers: speak 170-250 characters (was 540), plan 90-110 (was 340).

## Estimated cost per 8-seat game (server driver, list prices)

These are estimates from the measured token counts. No API key was available in this session to measure real usage.

| Setup | Per game |
| --- | --- |
| One-shot, Opus medium (before; $1.81 measured through `claude -p`) | about $1.45 |
| Conversation, Opus medium | about $1.10 |
| Conversation, Opus low effort (assumes about 300 thinking tokens a turn: not measured) | about $0.60 |
| Conversation, Sonnet 5.5 low | about $0.30 |
| Conversation, Haiku 5.5 | about $0.04 |

The conversation format alone saves about a quarter. The rest depends on thinking: effort and model.

## Quality check: 12 cloud games, conversation format

Each seat was played by its own subagent session that saw only its own requests (`sim/ai-runner.ts --brain files`,
`sim/ai/seat-wait.sh`). Same four fixed deals (2 at 6 seats, 2 at 8 seats, recommended presets, pack v2) for each
model. Records: [ai-players/conversation-games.jsonl](ai-players/conversation-games.jsonl).

| Deal | Haiku | Sonnet | Opus |
| --- | --- | --- | --- |
| 6p-d1 | Werewolf | Centaur | Centaur |
| 6p-d2 | Centaur | Pyre | Pyre |
| 8p-d1 | Werewolf | Werewolf | Centaur |
| 8p-d2 | Centaur | Centaur | Centaur |
| Werewolf-team seat eliminated | 2 of 4 | 2 of 4 | 3 of 4 |
| Centaur votes that hit the Werewolf team | 8 of 13 | 8 of 12 | 8 of 12 |
| Turns lost to the deadline | 3 | 1 | 6 |

All three played coherent games: claims, contradictions caught, wolves covering with census roles. Haiku's 6p-d1 loss
was a table that voted out a Rustler whose look the Pickpocket had confirmed. Four deals cannot separate the models;
nothing here shows the conversation format hurting play. Opus seats were the slowest and lost the most turns to the
120-second round deadline, a harness effect (agent sessions, not single API calls).

Caveats: subagent sessions are not the production call (their own system prompt and tools, no effort setting), so these
games check the format and the models' play, not the token counts.

## Next

1. Measure real usage once with an API key: one 8-seat game per setup above (about $2 in all).
2. Decide the tiers: strong = Opus at low effort and fast = Sonnet 5.5 at low effort would put a game at about
   $0.30-0.60. Haiku 5.5 needs a longer quality run before it is offered.
