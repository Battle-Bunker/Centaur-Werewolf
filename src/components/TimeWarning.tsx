/**
 * The last seconds of a timed phase, said out loud. The rings and the small countdowns in the side panel are easy to
 * miss while talking on video (the 1 Dec 2026 play-test: "the timer ran out without warning"), so in the last
 * `WARN_S` seconds of the night's planning, the discussion and the vote, a bar shows above the table saying how long
 * is left and what happens to anything not done by then. It is for seated players only, and it says nothing a player
 * has already dealt with (a vote cast, a night marked ready).
 */
import { myNight } from "../app/night";
import { useApp, useNow } from "../app/store";
import { timeWarning } from "../app/timeWarning";
import { IconClock } from "./icons";

export function TimeWarning() {
  const { view } = useApp();
  const now = useNow(250);
  const game = view?.game, mine = game?.mine;
  if (!view || !game || !mine) return null;
  const phase = view.phase;
  const ends = phase === "night" ? game.planEndsAt : phase === "day" ? game.dayEndsAt : phase === "vote" ? game.voteEndsAt : null;
  const n = phase === "night" ? myNight(view) : null;
  const w = timeWarning({
    phase, ends: ends ?? null, now,
    planReady: !!mine.planReady,
    nightOpen: !!n?.open,
    voted: mine.vote !== null && mine.vote !== undefined,
    dayReady: !!game.ready[mine.seat],
  });
  if (!w) return null;
  return (
    <div className={`time-warning${w.urgent ? " is-urgent" : ""}`} role="status" aria-live="polite">
      <IconClock size={16} /> <b className="mono">{w.secs}s</b> <span>{w.text}</span>
    </div>
  );
}
