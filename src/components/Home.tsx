/** The front page (create or join a table, or go back to one) and the gate shown to someone who opened an invite. */
import { useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../../convex/_generated/api";
import { TOKEN } from "../app/session";
import { useApp } from "../app/store";
import { ROLES } from "../../shared/roles";
import { CommandButton } from "./bits";
import { IconArrowRight, IconBook, IconChat, IconMoon, IconSun, IconVote } from "./icons";
import { SHORTCUT } from "../palette/Palette";
import { CardFace, thumbSrc as art } from "../cards/RoleArt";

const FAN = ["sage", "phoenix", "werewolf", "centaur", "spooker"];
const PHASE_LABEL: Record<string, string> = { lobby: "in the lobby", night: "night", day: "day", vote: "voting", ended: "game over" };

export function Home() {
  const { exec, go } = useApp();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [playtest, setPlaytest] = useState(false);
  const mine = useQuery(api.rooms.mine, { token: TOKEN });
  const run = async (kind: "create" | "join") => {
    if ((kind === "join" && code.length !== 4) || busy) return;
    setBusy(kind);
    // No name is asked for or sent: the server seats you under your account's.
    await (kind === "create" ? exec("room.create", playtest ? { playtest: true } : {}) : exec("room.join", { code })).catch(() => {});
    setBusy(null);
  };
  return (
    <div className="home" id="main">
      <section className="home-hero">
        <div className="home-fan" aria-hidden>
          {FAN.map((r, i) => <CardFace key={r} role={r} style={{ ["--i" as string]: i - 2 }} />)}
        </div>
        <div className="home-title">
          <div className="eyebrow">A one-night game of hidden roles</div>
          <h1>Centaur <i>Werewolf</i></h1>
          <p className="home-lede">Everyone is dealt a card. In one night the cards are peeked at, traded and stampeded. At dawn you talk, accuse, and vote: and you win by the card in front of you, which may not be the one you were dealt.</p>
        </div>
      </section>

      <section className="home-panel" aria-label="Sit down at a table">
        <div className="home-actions">
          <button className="btn btn-primary btn-lg" disabled={!!busy} onClick={() => void run("create")} title="Open a new table and invite others with its code.">
            {busy === "create" ? "Opening a table…" : "Open a new table"}
          </button>
          <label className="check home-playtest" title="Everyone at the table will see that it is a play-test table. Its host may fix the deal and sees every card.">
            <input type="checkbox" checked={playtest} onChange={e => setPlaytest(e.target.checked)} /> A play-test table <span className="quiet small">(the host may fix the deal and sees every card; shown to everyone)</span>
          </label>
          <div className="home-or"><span>or join one</span></div>
          <div className="home-join">
            <input className="input input-lg code-input" value={code} maxLength={4} placeholder="CODE" aria-label="Room code, four letters" autoCapitalize="characters" spellCheck={false}
              onChange={e => setCode(e.target.value.replace(/[^a-zA-Z]/g, "").toUpperCase())} onKeyDown={e => { if (e.key === "Enter") void run("join"); }} />
            <button className="btn btn-secondary btn-lg" disabled={code.length !== 4 || !!busy} onClick={() => void run("join")} title={code.length !== 4 ? "A room code is four letters." : "Sit down at that table."}>
              {busy === "join" ? "Joining…" : "Join"}
            </button>
          </div>
        </div>
        {!!mine?.length && (
          <div className="home-rejoin">
            <div className="eyebrow">Your tables</div>
            <ul>
              {mine.map(r => (
                <li key={r.code}>
                  <button type="button" className="rejoin" onClick={() => go(r.code)}>
                    <b className="mono">{r.code}</b><span>as {r.name}{r.host ? " · host" : ""}</span><span className="quiet">{r.players} seated · {PHASE_LABEL[r.phase] ?? r.phase}</span><IconArrowRight size={16} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="home-how" aria-label="How a game goes">
        <ol>
          <li><IconMoon /><b>Dusk</b><span>Look at your card. Queue your night move before your turn comes, so it plays by itself.</span></li>
          <li><img src={art(null)} alt="" width={22} height={22} /><b>Night</b><span>Every role in the deck takes a turn on one clock, held or not, so the timing gives nothing away.</span></li>
          <li><IconSun /><b>Day</b><span>Talk it through. Claim, accuse, bluff. When everyone is ready, or time is up, the talking stops.</span></li>
          <li><IconVote /><b>Vote</b><span>A short timed vote. The most-voted player is out; every card turns over, and you win by the card you hold.</span></li>
        </ol>
        <div className="home-foot">
          <CommandButton id="ui.showRoles" variant="quiet" icon={<IconBook />}>Browse the {ROLES.length} cards</CommandButton>
          <span className="quiet"><IconChat size={14} /> Press <kbd>{SHORTCUT}</kbd> anywhere to search or do anything.</span>
        </div>
      </section>
    </div>
  );
}

/** Rooms this page has had a seat in: someone who was removed from one is not put straight back. */
const seatedHere = new Set<string>();
export const noteSeated = (code: string) => { seatedHere.add(code); };

/**
 * Someone who opened an invite link and has no seat yet. They are signed in, so they are seated at once under their
 * account's name: nothing is asked. Only someone who had a seat here and lost it (removed by the host) is asked first.
 */
export function JoinGate() {
  const { view, exec } = useApp();
  const v = view!;
  const [failed, setFailed] = useState<boolean>(() => seatedHere.has(v.code));
  const tried = useRef(false);
  const join = () => { setFailed(false); void exec("room.join", { code: v.code }).catch(() => setFailed(true)); };
  useEffect(() => { if (!tried.current && !seatedHere.has(v.code)) { tried.current = true; join(); } }, [v.code]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="center-note" id="main">
      <div className="center-note-card join-gate">
        <div className="join-gate-seats" aria-hidden>{v.players.slice(0, 8).map(p => <span key={p.id} className="join-gate-seat">{p.name.slice(0, 1).toUpperCase()}</span>)}</div>
        <div className="eyebrow">You are invited</div>
        <h2>Room <span className="mono">{v.code}</span></h2>
        <p className="quiet">{v.players.length} at the table{v.phase !== "lobby" ? ". A game is under way: you will watch this round and be dealt in next." : ", waiting in the lobby."}</p>
        {failed ? <button className="btn btn-primary btn-lg" onClick={join} title="Sit down at this table.">Take a seat</button> : <p className="quiet" role="status">Taking your seat…</p>}
      </div>
    </div>
  );
}
