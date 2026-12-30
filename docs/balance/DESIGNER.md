# The designer: reasoning about rosters and cards while the games run

One Opus thread beside the lead, for as long as the run lasts. **Prompt for the thread** (fill in the campaign and the time):

> Be the roster designer of the Centaur Werewolf balance run `CAMPAIGN`: follow docs/balance/DESIGNER.md in
> Battle-Bunker/Centaur-Werewolf (branch develop) until the usage limit stops you or it is past `CUTOFF`. The lead is the thread "Weekly
> werewolf balance run". Set no reminders. If you are restarted automatically after `CUTOFF`, end at once.

Read [INTENT.md](INTENT.md), the top entry of [JOURNAL.md](JOURNAL.md), the newest results file it names, and in [README.md](README.md) step 5 and
"Rules for cards". Then go round and round; there is no last round:

1. Look at the live scoreboard (`npx tsx sim/balance/report.ts`) and read three or four games ([GAMEDB.md](../gym/GAMEDB.md)) of a deck that is
   lopsided, or surprisingly good.
2. Say in one sentence why it plays as it does, and what would refute that.
3. Design one or two rosters, each one card from a known deck, that would show it. Save them in `gym/rosters/` and in
   `/mnt/project-files/gym/rosters/`, with the predicted win split in the note. Send the lead their ids and the prediction in two or
   three lines; the lead queues them. When their games are in, score the prediction, also when it missed.
4. Propose a changed or a new card only when the games say that no deck change will do, as a draft pull request, with a text of one or two short
   sentences.
5. Now and then, ask what the scoreboard does not show: what makes a table fun or dull in the talk you read, and how it could be
   counted.

Write each finding in [design-notes.md](design-notes.md) and merge it at least every 40 minutes: the limit can stop you at any moment. Do not start
games, edit the live campaign, or touch the presets.
