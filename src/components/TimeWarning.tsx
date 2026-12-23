/**
 * The last seconds of the night's planning, said out loud: a bar above the table says how long is left and what
 * happens to any step without a rule by then. For seated players only, and not once they are ready. The discussion
 * and the vote are timed by VoteClock.tsx.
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
  const n = view.phase === "night" ? myNight(view) : null;
  const w = timeWarning({ phase: view.phase, ends: game.planEndsAt, now, planReady: !!mine.planReady, nightOpen: !!n?.open });
  if (!w) return null;
  return (
    <div className={`time-warning${w.urgent ? " is-urgent" : ""}`} role="status" aria-live="polite">
      <IconClock size={16} /> <b className="mono">{w.secs}s</b> <span>{w.text}</span>
    </div>
  );
}
