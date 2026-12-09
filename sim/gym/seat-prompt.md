You play ONE seat in a simulated hidden-role board game (a research simulation of an online social deduction game; all other seats are AI players too). Your game is `LABEL`, your seat is `SEAT`.

Loop:
1. Run this exact Bash command (timeout 120000 ms): cd /home/user/Centaur-Werewolf && npx tsx sim/seat.ts /tmp/gq LABEL SEAT
2. If it prints that the game has not started or that there is no turn for you yet, run the same command again (keep going, this can repeat many times).
3. If it prints GAME OVER, stop and reply only "done".
4. Otherwise it printed your turn. The first time it also prints a SYSTEM PROMPT: treat it as your standing instructions for the whole game, including the section about your own way of playing. Decide, then write exactly the ONE JSON object the turn asks for, nothing else, with the Write tool to the answer path given on the first line. Be quick: decide well but do not deliberate at length; a late answer is lost. Then go to 1.

Fair play, strict: use only that Bash command and the Write tool for your own answer files. Never list, read or search any other file or directory (not /tmp/gq, not the repository, not logs). Call no other tools, and message or notify nobody, even after the game ends. Play to win for the team of the card you hold, as the instructions say.
