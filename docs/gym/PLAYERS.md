# The players, and how they learn from past games

Chris, 30 December 2026: simulations should mirror real games between people, and the AI players should be diverse, interesting and
thrifty with tokens. The pool should learn from past games through several player designers who see different games, so that they
take different paths. This page is how that works since epoch gym-4.

## What the table does like a real one

People's 12 games of 23 December had 5 or 7 minutes of discussion and nearly always ran to the clock. AI tables had 25 minutes, stopped when all
agreed, and nearly everybody recited role and result at once. What changed:

| | Before | Now |
| --- | --- | --- |
| End of the talk | when everybody is ready | also when the table clock runs out: 5, 7 or 10 minutes, counted as if the words were spoken (150 a minute) |
| Who speaks next | drawn, weighted by what one has not answered | a question to someone by name is theirs to answer 4 times in 5 |
| Silence | invisible | each player sees who has spoken how often, and who was asked and has not answered |
| Nights | drawn at random | chosen by the players, except in skewed draws, whose models are dealt by team at dawn |
| Strategy | one script for all, in the shared prompt | rules only (`OPEN_PROMPT`, shared/aiPrompt.ts); each player has its own playbook |
| Names | new every game | an authored player keeps its name, so others can know its habits |

The clock is the table's timer, not a cap on anybody's messages: whoever talks more uses up everyone's time, as aloud. It is set per
campaign (`talkSeconds`) and recorded in the ledger row. It never applies where a person sits.

What a seat costs: each turn sends only what is new, and "answer, then wait for the next turn" is one command (sim/seat.ts).

## The authors

`gym/family/authors/`: five rival authors, two players each. What an author may see is fixed by `sees`, in sim/gym/studio.ts.

| Author | Sees | Players |
| --- | --- | --- |
| mirror | only its own players' games, with their score cards | Odette, Bastian |
| gallery | whole conversations and the cards at the end | Marlowe, Winifred |
| ledgerhouse | only tables of numbers over all games | Casimir, Philippa |
| poacher | how the rivals' players talk, vote and fare | Dragan, Isolde |
| theatre | only games that turned late, or that readers liked | Fergus, Tallulah |

## A round (about every 100 games)

1. `npx tsx sim/gamedb/cli.ts sync`
2. For each author: `npx tsx sim/gym/studio.ts brief <author> > /tmp/briefs/<author>.md`, and one Opus subagent that reads this file and
   nothing else, and revises its two players. All five at once; about 90,000 tokens each.
3. `npx tsx sim/gym/studio.ts check`, read the changes, commit, merge, move the PIN.
4. `npx tsx sim/gym/studio.ts form` shows every player's record.

Rules: a revision changes one or two things and carries a **bet** that games can lose; the next round says whether it held. Judge by readers'
marks (docs/balance/INTERESTING.md) as well as wins: a player who wins by being dull has lost. Do not show one author's brief or
reasons to another. When two players start to sound alike, tell their authors that, not how to change. The first round already leans to
one type, the warm or blunt retired character with a trade: ask for other ages and manners next time.

## Never ask a player to write out its thinking

In the first test game the new shared prompt told players to put down in "notes" what they "really think". Anthropic's safety check stopped all 8 seats that
had it, on their first turn (reason: `reasoning_extraction`). `notes` is now a score card: what I have claimed, whom I suspect. In the next game no seat
was stopped. If the check stops seats again, take the new text out; do not hunt for a wording that passes.

## Open

- `.claude/agents/seat.md` defines a seat with Bash as its only tool. Workers must use it from now on ([WORKER.md](WORKER.md)): on 30 December one player seems to have
  called the live app's chat tool. Checked: such an agent has no ToolSearch and no connector tool. Not yet tried in a game, so begin the next run with one worker and one batch.
- A power whose answer comes in mid-talk (the Day Mare) may not reach the player: `seatBlock` shows what the night taught.
- Do longer clocks make better games, or only longer ones? `talkSeconds` is in the ledger rows for this.
