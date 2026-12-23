/**
 * The frame every screen sits in. Its regions are fixed now so later features slot in without a redesign:
 *
 *   header   brand · room · phase · connect · command palette trigger · account
 *   table    the circle of seats (most of the screen; each seat's tile is where a video stream will go)
 *   side     this player's own panel in a game: role and plan, journal, chat, results
 *   (lobby)  in the lobby the stage is one page instead (Lobby.tsx): the setup, the table talk and the table as tabs
 *   dock     the assistant panel along the bottom, height adjustable, collapsed by default
 *
 * On a phone the side panel becomes a sheet under the table.
 */
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { COMMAND } from "../../shared/commands";
import { useAccount } from "../app/account";
import { useApp } from "../app/store";
import { Palette, PaletteTrigger } from "../palette/Palette";
import { CommandButton } from "./bits";
import { Curtain } from "./Curtain";
import { ConnectDialog } from "./ConnectDialog";
import { PresetsDialog } from "./Presets";
import { AdvancedDialog } from "./NightOrder";
import { ConnectPage } from "./ConnectPage";
import { GrantPage } from "./GrantPage";
import { Home, JoinGate, noteSeated } from "./Home";
import { Lobby } from "./Lobby";
import { IconFlask, IconPanel, IconPlug, IconSpark, IconWarn } from "./icons";
import { MediaBar } from "./MediaBar";
import { CharacterGallery } from "./RoleBook";
import { RolesInPlay, RolesInPlayDialog } from "./RolesInPlay";
import { SidePanel } from "./SidePanel";
import { AccountMenu, SignIn } from "./SignIn";
import { Table } from "./Table";
import { TimeWarning } from "./TimeWarning";
import { TurnTrack } from "./TurnTrack";
import { VoteClock } from "./VoteClock";
import { CardBack } from "../cards/RoleIcon";

export function Shell() {
  const { route, code, view, ui, toasts, go, link, dialog } = useApp();
  const account = useAccount();
  const phase = view?.phase;
  const dusk = phase === "night";
  const theme = phase === "night" ? "night" : phase === "vote" ? "vote" : "day";
  const inRoom = route.kind === "room" && !!view?.me;
  if (view?.me) noteSeated(view.code);
  useEffect(() => { document.documentElement.dataset.theme = theme; document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "night" ? "#0b1712" : theme === "vote" ? "#7d0f16" : "#efe6d1"); }, [theme]);
  useEffect(() => { document.title = view ? `${view.code} · ${phase === "lobby" ? "Lobby" : phase === "night" ? "Night" : phase === "day" ? "Day" : phase === "vote" ? "Vote" : "Result"} · Centaur Werewolf` : "Centaur Werewolf"; }, [view?.code, phase]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`app${link === "reconnecting" ? " is-reconnecting" : ""}`} data-theme={theme} data-phase={dusk ? "dusk" : (phase ?? route.kind)}>
      <a className="skip" href="#main">Skip to the table</a>
      <Header />
      {link === "reconnecting" && code && <div className="offline" role="status"><span className="offline-spin" aria-hidden /><IconWarn size={16} /> Reconnecting to the table… Nothing you do is sent until the connection is back.</div>}

      {account.state === "loading" ? <Loading words="Checking who you are…" />
        : account.state === "out" ? <SignIn route={route} />
        : route.kind === "connect" ? <ConnectPage request={route.request} />
        : route.kind === "grant" ? <GrantPage request={route.request} />
        : !code ? <Home />
        : view === undefined ? <Loading />
        : view === null ? (
          <div className="center-note">
            <div className="center-note-card">
              <div className="eyebrow">No such table</div>
              <h2>There is no room {code}.</h2>
              <p className="quiet">Check the four letters, or start a new table. Rooms disappear when everyone has left.</p>
              <button className="btn btn-primary" onClick={() => go(null)}>Back to the front page</button>
            </div>
          </div>
        )
        : !view.me ? <JoinGate />
        : view.phase === "lobby" ? <Lobby />
        : (
          <div className={`stage${ui.sidebar ? "" : " no-side"}`}>
            <main className="table-area" id="main" tabIndex={-1}>
              <TurnTrack />
              <VoteClock />
              <TimeWarning />
              <MediaBar />
              <Table />
              <RolesInPlay />
            </main>
            {ui.sidebar && <SidePanel />}
          </div>
        )}

      {inRoom && <AssistantDock />}
      {inRoom && <Curtain />}
      <Palette />
      {dialog?.kind === "roles" && <CharacterGallery />}
      {dialog?.kind === "connect" && <ConnectDialog />}
      {dialog?.kind === "presets" && <PresetsDialog />}
      {dialog?.kind === "advanced" && <AdvancedDialog />}
      {dialog?.kind === "inplay" && <RolesInPlayDialog />}
      <div className="toasts" role="status" aria-live="polite">{toasts.map(t => <div key={t.id} className={`toast${t.tone ? ` toast-${t.tone}` : ""}`}>{t.text}</div>)}</div>
    </div>
  );
}

function Loading({ words = "Finding the table…" }: { words?: string }) {
  return (
    <div className="center-note" aria-busy="true">
      <div className="loading-deck" aria-hidden><span /><span /><span /></div>
      <p className="quiet">{words}</p>
    </div>
  );
}

function Header() {
  const { view, ui, go, setDialog, route, exec } = useApp();
  const signedIn = useAccount().state === "in";
  const phaseWords = !view ? null
    : view.phase === "lobby" ? "Lobby"
    : view.phase === "night" ? "Night · planning"
    : view.phase === "day" ? "Day · discussion" : view.phase === "vote" ? "The vote" : "Result";
  const inRoom = route.kind === "room" && !!view?.me;
  return (
    <header className="top">
      <button type="button" className="brand" onClick={() => go(null)} title="Front page (you keep your seat)">
        <CardBack size={30} />
        <span className="brand-name">Centaur <i>Werewolf</i></span>
      </button>
      {view && (
        <button type="button" className="room-chip" onClick={() => void exec("ui.copyInvite")} title={COMMAND["ui.copyInvite"].tooltip} data-command="ui.copyInvite">
          <span className="room-chip-label">Room</span><b>{view.code}</b>
        </button>
      )}
      {phaseWords && <span className={`phase-chip phase-${view!.phase}`}>{phaseWords}</span>}
      {view?.playtest && <span className="playtest-badge" title="A play-test table, chosen when the room was created. Its host may fix the deal and sees every card. Everyone at the table sees this badge."><IconFlask size={14} /> Play-test table</span>}
      <span className="top-space" />
      {inRoom ? (
        <button type="button" className={`btn btn-quiet top-connect${view!.connections.length ? " is-on" : ""}`} onClick={() => setDialog({ kind: "connect" })} title="Connect an AI assistant to your account, and see what it may do at this table">
          <IconPlug /><span className="hide-sm">{view!.connections.length ? `${view!.connections.length} assistant${view!.connections.length > 1 ? "s" : ""} here` : "Connect assistant"}</span>
        </button>
      ) : route.kind === "home" && signedIn && (
        <button type="button" className="btn btn-quiet top-connect" onClick={() => setDialog({ kind: "connect" })} title="Connect an AI assistant to your account">
          <IconPlug /><span className="hide-sm">Assistants</span>
        </button>
      )}
      <PaletteTrigger />
      {inRoom && view!.phase !== "lobby" && <CommandButton id="ui.toggleSidebar" variant="quiet" aria-pressed={ui.sidebar} aria-label={ui.sidebar ? "Hide the side panel" : "Show the side panel"} icon={<IconPanel />} className="top-panel"><span className="sr-only">Panel</span></CommandButton>}
      <AccountMenu />
    </header>
  );
}

/**
 * The assistant panel. The in-app assistant comes later; the panel, its toggle command and its adjustable height are
 * here so the table is already laid out around it. For now it points to connecting an outside assistant.
 */
function AssistantDock() {
  const { ui, setUi, view, setDialog } = useApp();
  const drag = useRef<{ y: number; h: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const move = (e: PointerEvent) => { if (drag.current) setUi({ dock: Math.max(120, Math.min(innerHeight * 0.6, drag.current.h + drag.current.y - e.clientY)) }); };
  const n = view?.connections.length ?? 0;
  return (
    <section className={`dock${ui.assistant ? " is-open" : ""}${dragging ? " is-dragging" : ""}`} style={ui.assistant ? { height: ui.dock } : undefined} aria-label="Assistant">
      {ui.assistant && <div className="dock-grip" role="separator" aria-orientation="horizontal" aria-label="Resize the assistant panel" title="Drag to resize" tabIndex={0}
        onKeyDown={e => { if (e.key === "ArrowUp") setUi({ dock: Math.min(innerHeight * 0.6, ui.dock + 24) }); if (e.key === "ArrowDown") setUi({ dock: Math.max(120, ui.dock - 24) }); }}
        onPointerDown={e => { drag.current = { y: e.clientY, h: ui.dock }; setDragging(true); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={move} onPointerUp={() => { drag.current = null; setDragging(false); }} />}
      <div className="dock-bar">
        <IconSpark size={16} className="dock-icon" />
        <span className="dock-title">Assistant</span>
        <span className="dock-note">{n ? `${n} connected from outside` : "Not connected"}</span>
        <span className="top-space" />
        <CommandButton id="ui.toggleAssistant" variant="quiet">{ui.assistant ? "Close" : "Open"}</CommandButton>
      </div>
      {ui.assistant && (
        <div className="dock-body">
          <div className="dock-empty">
            <p><b>An assistant will sit here.</b> It will see exactly what you can see, and act only through the same commands as the palette, so it can never do more than you could.</p>
            <p className="quiet">Until then you can connect one you already use, such as Claude, over MCP.</p>
            <button type="button" className="btn btn-plain" onClick={() => setDialog({ kind: "connect" })}><IconPlug /> Connect an assistant</button>
          </div>
          <input className="input" disabled placeholder="Ask the assistant… (coming later)" aria-label="Message the assistant" />
        </div>
      )}
    </section>
  );
}
