# AI players

A host can fill any seats with AI players. They play the real game: every decision they make becomes registry commands
dispatched as that player through the same dispatcher, availability checks and presence gate as a person's
(`convex/commands.ts` `dispatch`, caller `{ player, ai: true }`, messages stored with `via: "ai"`). They see only
their own seat's view. They are marked AI in the lobby, at the table, in the chat and in the result.

| Piece | Where |
| --- | --- |
| The turn contract (request, answer, validation, commands) | `shared/ai.ts` |
| The prompt pack, versioned, with optional heuristics for A/B tests | `shared/aiPrompt.ts` |
| When turns happen, round release, heartbeats, claiming and answering | `convex/ai.ts` |
| Server driver (Anthropic API, only with `ANTHROPIC_API_KEY`) | `convex/aiServer.ts`, `convex/aiModel.ts` |
| External driver (one `claude -p` call per turn) and all-AI games | `sim/ai-runner.ts`, budget meter `sim/budget.ts` |
| Lobby controls | `src/components/AiControls.tsx` |
| Tests | `tests/ai.test.ts`, `e2e/ai-players.cjs` |

## Who is responsible

An AI player has no account. The signed-in host who adds it is recorded (`players.ai.addedBy`) and is the responsible
person. Only a host can add one (`room.addAI`), and only while a driver can answer its turns: the server driver (the
deployment has an API key) or a runner the host connected (`ai.connectRunner`). Without either, the button is disabled
and says why. A host may sit out (`room.sitOut`) to watch a table made entirely of AI players. At most 11 AI players
per table. AI players have no camera or microphone (`media.join` refuses them).

## Turns are event-driven and decision-shaped

No model polls. The server decides when a seat has a turn, and the turn asks for one decision.

- **Night**: one PLAN turn per AI seat at the deal. A copier copies with its first plan (the copy happens at once, as
  for a person) and is then given a second PLAN turn for the copied card's steps. After its plan is applied the seat
  says `night.ready` (not perceivable). A step the answer leaves out, or one the dispatcher refuses, stays random, as
  for a person.
- **Day**: speaking ROUNDS. The first round opens the discussion (under `openingStatements` it is the opening round,
  held and revealed with everyone's by the existing mechanism). After any message, once the table has been quiet for
  `AI_LIMITS.debounceMs` (3.5 s), the AI seats that have unseen messages from others get a turn, together. A seat that
  said it is ready is skipped unless it was named in a new message. Caps: 5 speaking turns and 4 messages per seat,
  6 rounds per discussion; a seat out of turns, or with nothing new to answer, is made ready.
- **Vote**: one VOTE turn per AI seat. Each SPEAK answer carries a `lean`; if the vote turn is not answered in time,
  the seat votes its last lean at the count instead of at random.

**No timing tells.** A round's perceivable effects (messages, ready marks, votes) are released only when every answer
of the round is in or its deadline passes, then posted in a random order at a fixed spacing
(`AI_LIMITS.postSpacingMs`). How long any one model took never reaches the table. There is no per-seat "thinking"
indicator; the table shows "AI players are thinking…" during a day round or the vote, never at night.

**Presence and the Hush.** While a game with AI seats runs, a pulse every 5 s sends each AI seat's heartbeat through the
gate, so a cut AI seat goes offline with exactly a person's lag. A cut seat is asked nothing (its turn is dropped,
just as a person's view is refused).

## The request

Built from the seat's own view (`convex/agent.ts` `view`, the MCP secrecy boundary) plus the public rules text and the
seat's notes from its previous turn. Nothing else goes in. Ordered for prompt caching:

1. **system**: the prompt pack, then the table digest (the game's rules, the deck with each card's rule, the night
   order, the rule settings and the deck's caveats). Identical for every seat of a table (a test checks it), so the
   seats share one cached copy.
2. **user**: the seat block (name, seat, dealt card and status, the personal night timeline, public proclamations and
   marks), the table talk so far with the new part marked, the seat's own notes, and what is asked now with the exact
   JSON shape of the answer.

Measured on a 6-seat table: system about 26,600 characters (about 10,500 tokens, cached after the first call); user
about 1,500 characters for a plan, 1,400 to 3,000 for a speak or vote turn as the talk grows (400-800 tokens).

The answer is one JSON object: PLAN `{ notes, rules: [{ step, as?, plan }] }`, SPEAK
`{ notes, say, ready, lean, power? }`, VOTE `{ notes, vote }`. `shared/ai.ts` finds it in the text, validates it,
and turns it into commands; the dispatcher then applies the game's own checks. Notes (under 700 characters asked) are
the seat's only memory between turns.

## Drivers

- **External** (`npx tsx sim/ai-runner.ts serve --key <key>`): claims the room's turns over HTTP
  (`POST /ai/turns`, `POST /ai/answer`, authorised by the room's runner key) and answers each with one `claude -p`
  call: replacement system prompt, no tools, no MCP, no settings, JSON output, `--max-budget-usd` per call, every cost
  recorded in the budget meter. `--brain fake` answers with scripted valid decisions (tests).
- **Server** (`convex/aiServer.ts`): a Convex action per turn, calling the Messages API with the same request: the
  system prompt as a cached block, adaptive thinking at the tier's effort, the server-side refusal fallback. Tier
  `strong` or `fast` is a table setting (`room.setAITier`); the model ids live only in `convex/aiModel.ts`.

### Owner step to enable AI players on a deployment

Set the key on the deployment (never in the repository), e.g. `npx convex env set ANTHROPIC_API_KEY sk-ant-...` for
the deployment that should offer AI players. Without it, "Add an AI player" stays disabled with the reason. The server
driver is unit-tested with a stubbed client only; it has not been run against the live API from here.

## Cost (external driver, Opus, list prices as the CLI reports them)

First call at a table about $0.11 (it writes the 10.5k-token system prompt to the cache), each later call about
$0.025-0.03 (cache read, a few hundred new tokens, 600-1,100 output tokens of which about two thirds thinking). A game
is about 6 calls per seat (1 plan, 4 speak, 1 vote). Projected: 5 seats about $0.9, 6 about $1.05, 7 about $1.2,
8 about $1.4 per game, against $2.9-6.3 for the 22 Nov harness. Measured figures: `docs/research/ai-players-budget.md`.
