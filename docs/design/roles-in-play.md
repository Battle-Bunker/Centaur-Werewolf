# Roles in play: design note

The deck is public: N players plus 3 to 6 centre cards, duplicates allowed. Every deduction rests on it ("three people
claim two Centaur cards"), yet during a game nothing showed it: the night-order track lists actions, not cards, omits
characters with no night action and gives no count per card.

## Who looks, when, for what

| When | Question | So the view must |
|---|---|---|
| Night, planning | What could I meet tonight? Which cards should my rules branch on? | be visible beside the plan builder without leaving it |
| Day | Which claims are possible? How many of each card exist? What is unaccounted for? | be glanceable while talking and typing; counts and teams first |
| Vote (short) | How many Werewolves are there at all? | answer in a glance: no tap |
| Result | What was in the deck, next to what was revealed? | stay where it was |
| Newcomers, any time | What does that card do? | give the full card and rule one hover or tap away, in the game |

## Forms considered

1. **A tab in the side panel.** Fails: the panel is often closed, its tabs already carry the plan and the talk (the
   roster would replace the thing it is consulted for), and on a phone the panel has about 270 px.
2. **Inside the ring's centre.** Fails: the centre is the phase's own stage (clock, ready button, centre cards, pick
   hints) and shrinks to a strip with many seats.
3. **A header button opening a sheet.** One tap, costs no space, works on a phone, but it is never *seen*: counts
   during a 20-second vote would need a tap, and a modal covers the table.
4. **An overlay toggled over the table.** Covers seats, which are the night's pick targets and the ballot.
5. **A rail docked to the table's bottom edge**, above the Assistant dock. Always in view, in the same place in every
   phase, never over a control; costs one row of height.

## Decision

**5, with 3 as its second level**: the tabletop habit of laying the role tokens out at the table's edge.

- **Rail** (`RolesInPlay`, under the table): "Roles in play · 9 cards: 6 players + 3 centre", then one group per team
  in the deck builder's order and colours (Werewolf, Centaur, Pyre, Loner): dot, team name, the team's count, a rule
  in the team's colour, and its characters as icons with names. A duplicate is one icon with a count badge and "×2".
  Names drop to icons alone when the row would not fit (measured, not guessed). Hover, focus or tap an icon: the full
  printed card and complete rule. 54 px; a chevron folds it to a 36 px line of team counts, remembered per viewer
  (`localStorage` `cw.inplay`). It never overlaps the table, so it cannot cover a pick target or a button.
- **Full list** (`RolesInPlayDialog`; click the rail's title, press **D**, or the palette's "See the roles in play"):
  the *same component as the lobby's deck list* (`DeckByTeam.tsx`: team heading with how the team wins, per-team
  count, coloured rule, one row per character with icon, count badge, description, when it acts, ×n). The lobby's deck
  builder is built from the same section and row, adding only its search, filters and steppers, so the two cannot
  drift apart. Read-only in game: no search, no steppers.
- **Phone**: not a shrunken rail. One 38 px line under the table, "Roles in play 9 · ● W 2 ● C 4 ● P 2 ● L 1 ›",
  the whole line a button that opens the full list as a sheet from the bottom.
- **Lobby**: no rail. The deck builder and the centre's fan already show the deck there; a second copy would confuse.
- **Order**: team in roster order, then roster order within the team (`shared/roster.ts`), the same as the deck
  builder and as the assistant's `table.deck`. Never the engine's order, which is the deal.
- **Leaks nothing**: it reads the deck as a multiset and nothing else. No "claimed" marks, no hint of hand or centre.
  The deck cannot change after the deal (every setup command is lobby-only), so the room's deck is this game's.
- **Left out on purpose**: private tick-off notes. They would add a control to every row and break the match with
  the lobby list; the "when it acts" line of the shared row already marks the night's actors.

Every role icon in the deck lists is a `RoleIcon` ([avatars.md](avatars.md), section 9), so the full card beside an
icon is the app's one role preview: hover or focus on a wide screen, a tap on a phone. Where a click on the icon has a
job (the lobby opens the role reference) the icon sits in a button and still previews on hover, focus and long press.

## Amendment, 23 Dec 2026: the rail is a set of tokens

The owner asked for suspicion tokens to be moved by hand, "the feel of moving physical tokens across a board". The rail
is now where they live, and the points above that say otherwise are superseded.

- **Piles**: per team, the team's own token (its letter), then one per character. A pile's thickness is what is left on it.
- **"x/n"** on a pile's top right corner: x places (players and centre cards) carry the viewer's token, n copies are in the
  deck (for a team: its cards). Nothing stops x passing n, since a guess may name two suspects for one card; the count then turns amber.
  A viewer who cannot place tokens (a spectator, or after the game) sees n alone.
- **By hand** (`src/components/tokenDrag.ts`): drag from a pile to a player or a centre card, between places, or back to
  the rail to remove. Let go elsewhere (or Escape) and it returns. Same size everywhere: 38 px, 30 px on a phone.
- **By menu**: as before. Menu, drag, palette and assistants all use `notes.token`; `src/app/tokenBoard.ts` shows a change
  before the server answers. In the vote a click on a token is still a vote for its seat; a drag is not.
- **Team tokens** say how the team wins at this table, from its deck and rules (`src/app/teamWins.ts`).
- **Phone**: the piles are on the rail too, scrolled sideways (a finger moving up takes a token). The chevron folds to
  the one line of counts, which opens the full list.
- Still leaks nothing: it adds only the viewer's own private tokens.
