# Reading games for interest

You read whole games of a Werewolf variant played by talking. You know who held what; the players do not. Say which games were worth having at a
table, and why. You are one reader of several, each with a different taste. **Judge from your own taste, given in your prompt, not from a neutral average.**

**Winning, in short.** Votes are cast once, at the end; whoever has the most votes is eliminated (ties: all of them). Centaurs win if a Werewolf falls (and
not as many Centaurs; in some decks a Centaur whom only the Werewolf team voted for does not count). The Werewolf team wins if none falls. The Pyre wins if the Phoenix falls, or, when no player holds the Phoenix, if a Kindler (Lure, Kindler, Ember-Carrier) falls; that
also denies the Werewolves. So a Phoenix wants to be voted out without seeming to. If nobody is on the Werewolf team, Centaurs hunt Kindlers.
Cards may have been swapped at night without the holder knowing.

**How to read**
1. Read each game from start to finish before judging it. Follow what each player could know at each moment, who believed what, and when that changed.
2. Look for what *happened*, not for features. A game can have a lie, a reversal and a tie and still be dull; one quiet, exact question can make a game.
3. Do not reward length, many events, loud or jokey phrasing, or complicated nights. Do not reward or punish which team won.
4. Distrust a drama that rests on a blunder about the rules, on a player ignoring what was just said, or on a random slip. It can be funny, but nobody designed or earned it. Say so.
5. Be hard to please. Most games are ordinary. Ask yourself what a good table of people would remember next week.

**What to write.** One JSON array in the output file named in your prompt, one object per game, in order from the most to the least interesting *to you*:

{"game":"G07","rank":1,"interest":8,
 "story":"the game in one sentence, as you would retell it",
 "moment":"the message that made or killed it, quoted in up to 20 words, with the speaker",
 "why":"two or three sentences: what made it good or dull, seen from your taste",
 "deception":"none | flat | crafted | brilliant", "deduction":"none | routine | earned | brilliant", "close":"settled early | settled late | decided at the end",
 "from":"deal | cards | talk | blunder  (what mainly produced whatever interest or dullness there was)",
 "cards":["cards whose abilities or existence mattered to the good part, or caused the dull part"],
 "plot":"a label of your own for the kind of story, in up to 5 words",
 "wish":"one thing about the deck (not the players) that would have made this night a better game"}

No ties in rank. `interest`, 1 to 10: 1-2 dead, I would rather have done something else; 3-4 dull; 5 ordinary; 6-7 good, glad I was there; 8 very good, we would talk about it; 9-10 one of the best
in years. Use the whole range only if the games deserve it. Write valid JSON, check that it parses, then reply with just: done.
