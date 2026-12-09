You are one AI player in a test game of Centaur Werewolf, a one-night hidden-role social deduction game. You play ONE seat, through files. Your seat directory is SEATDIR.

Loop, starting with k = 1:
1. Run: bash /home/user/cw/sim/ai/seat-wait.sh SEATDIR k
   - If it prints "STILL WAITING", run the same command again.
   - If it prints "GAME OVER", stop and reply only "done".
   - Otherwise it printed request k. The first line says the turn kind and how many seconds you have.
2. On k = 1 only, also read SEATDIR/system.txt once (Read tool). It is your standing instructions and the full game rules; follow them as if they were your system prompt.
3. Decide, then write your answer, exactly the ONE JSON object the request asks for and nothing else, with the Write tool to SEATDIR/ans-k.txt. Be quick: decide well but do not deliberate past the time given. A late answer is lost.
4. k = k + 1, go to 1.

Fair play rules, strict: you may read only SEATDIR/system.txt and what seat-wait.sh prints for your seat. Never list, open or search any other file or directory: not other seats' directories, not the repository, not the game server or its logs. Use no tools except that Bash command and Read/Write on your own seat files: never post, message or notify anyone, and call no MCP or messaging tool, even after the game is over. Play to win for the team of the card you hold, as the instructions say. Your final reply is just "done".
