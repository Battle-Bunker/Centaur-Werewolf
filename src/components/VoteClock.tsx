/**
 * The countdown to the vote, and then the vote's own: a band across the top of the table that nobody can miss. Calm
 * and plain while there is time; in the final minute it grows, heats from amber to red and beats once a second, a glow
 * closes in from the edges of the window, and the last ten seconds are counted in giant digits over the table. When
 * the vote opens the whole app turns crimson (`data-theme="vote"`, base.css), the curtain says so (Curtain.tsx), a
 * gong and horn sound (src/app/sounds.ts), and the band tells you to vote until you have.
 *
 * Everyone sees it, someone watching the round too. How loud it is at each moment: src/app/countdown.ts.
 */
import { useEffect, useRef, type CSSProperties } from "react";
import { countdown, cueAt, digits } from "../app/countdown";
import { useMedia } from "../app/media";
import { armSounds, play, setSpeaker } from "../app/sounds";
import { useApp, useNow, usePrevious } from "../app/store";
import { CommandButton } from "./bits";
import { IconSound, IconSoundOff } from "./icons";

export function VoteClock() {
  const { view, ui } = useApp();
  const { state } = useMedia();
  const now = useNow(200);
  const game = view?.game ?? null, mine = game?.mine ?? null;
  const phase = view?.phase === "day" || view?.phase === "vote" ? view.phase : null;
  const ends = phase === "day" ? game?.dayEndsAt : phase === "vote" ? game?.voteEndsAt : null;
  const voted = mine?.vote !== null && mine?.vote !== undefined;
  // Someone watching has no vote to cast: the band says what is happening without asking them for anything.
  const c = phase && ends ? countdown({ phase, ends, now, voted: voted || !mine }) : null;
  const secs = c?.secs ?? null;

  useEffect(armSounds, []);
  useEffect(() => { setSpeaker(state.outId); }, [state.outId]);
  const key = `${view?.round}:${view?.phase}`, before = usePrevious(key);
  const last = useRef<{ key: string; secs: number } | null>(null);
  useEffect(() => {
    if (before && before !== key && before === `${view?.round}:day` && phase === "vote" && ui.sounds) play("vote");
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!phase || secs === null) { last.current = null; return; }
    const cue = cueAt({ phase, was: last.current?.key === key ? last.current.secs : null, secs, voted: voted || !mine });
    last.current = { key, secs };
    if (cue && ui.sounds) play(cue, secs);
  }, [key, secs]); // eslint-disable-line react-hooks/exhaustive-deps

  // The tab's own title counts too, for someone looking at another tab.
  const code = view?.code;
  const title = !c || c.stage === "calm" || secs === null ? null : phase === "vote" ? `${c.stage === "vote" ? "VOTE NOW" : "Voting"} ${digits(secs)} · ${code}` : `${digits(secs)} to the vote · ${code}`;
  useEffect(() => { if (title) document.title = title; }, [title]);

  if (!view || !c || !phase || secs === null) return null;
  const target = voted ? view.players[mine!.vote!]?.name : null;
  const [head, text] =
    c.stage === "calm" ? ["until the vote", ""]
    : c.stage === "final" ? [secs > 30 ? "Final minute" : "Wrap it up", "The vote opens when this runs out."]
    : c.stage === "last" ? ["Get ready to vote", "Decide who you are voting for."]
    : !mine ? ["The table is voting", "You are watching this round."]
    : c.stage === "cast" ? [`You vote for ${target}`, "Click someone else to change it."]
    : ["Vote now", secs <= 10 ? "No vote? Yours will be random." : "Click the player you would eliminate."];
  const total = (phase === "day" ? view.settings.daySeconds : view.settings.voteSeconds ?? 20) * 1000;
  const style = { ["--heat" as string]: c.heat.toFixed(3), ["--left" as string]: Math.min(1, Math.max(0, (ends! - now) / total)).toFixed(4) } as CSSProperties;
  return (
    <>
      <div className={`vote-clock is-${c.stage}`} style={style} data-stage={c.stage}>
        <span className="vote-clock-bar" aria-hidden />
        <b key={c.stage === "calm" || c.stage === "cast" ? "still" : secs} className="vote-clock-time" role="timer" aria-label={`${phase === "day" ? "Time left to talk" : "Time left to vote"}: ${digits(secs)}`}>{digits(secs)}</b>
        <span className="vote-clock-words"><b>{head}</b>{text && <span>{text}</span>}</span>
        <CommandButton id="ui.toggleSounds" variant="quiet" className="vote-clock-sound" aria-pressed={ui.sounds} aria-label={ui.sounds ? "Turn the clock's sounds off" : "Turn the clock's sounds on"} icon={ui.sounds ? <IconSound size={18} /> : <IconSoundOff size={18} />}><span className="sr-only">Sounds</span></CommandButton>
      </div>
      {/* A screen reader hears the changes of stage, not every second. */}
      <span className="sr-only" role="status" aria-live="assertive">{c.stage === "calm" ? "" : `${head}. ${text}`}</span>
      {c.stage !== "calm" && c.stage !== "cast" && <div className={`vote-glow is-${c.stage}`} style={style} aria-hidden />}
      {c.big !== null && <div key={`${phase}${c.big}`} className={`vote-count is-${c.stage}`} aria-hidden>{c.big}</div>}
    </>
  );
}
