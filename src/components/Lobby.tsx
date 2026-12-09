/**
 * The lobby, a page of its own: the table's setup takes the whole stage instead of a narrow side panel, so the rules,
 * deck and timers have room to breathe. Three tabs: the setup (everyone sees it; only the host changes it), the
 * table talk, and the table itself (the ring of seats and their cameras, with the call's controls).
 */
import { useState, type ReactNode } from "react";
import { useApp } from "../app/store";
import { Chat, useUnread } from "./Chat";
import { IconChat, IconGear, IconTable } from "./icons";
import { MediaBar } from "./MediaBar";
import { Setup } from "./Setup";
import { Table } from "./Table";
import { TurnTrack } from "./TurnTrack";

export type LobbyTab = "setup" | "talk" | "table";

export function Lobby() {
  const { view } = useApp();
  const [tab, setTab] = useState<LobbyTab>("setup");
  const unread = useUnread(tab === "talk");
  const n = view!.players.length;
  const tabs: { id: LobbyTab; label: string; icon: ReactNode; extra?: ReactNode }[] = [
    { id: "setup", label: "Table setup", icon: <IconGear size={16} /> },
    { id: "talk", label: "Table talk", icon: <IconChat size={16} />, extra: unread > 0 && <span className="badge" aria-label={`${unread} unread`}>{unread}</span> },
    { id: "table", label: "The table", icon: <IconTable size={16} />, extra: <span className="lobby-tab-count" aria-label={`${n} seated`}>{n}</span> },
  ];
  return (
    <main className="lobby" id="main" tabIndex={-1}>
      <div className="lobby-tabs" role="tablist" aria-label="Lobby">
        {tabs.map(t => (
          <button key={t.id} type="button" role="tab" id={`lobby-tab-${t.id}`} aria-selected={tab === t.id} aria-controls={`lobby-panel-${t.id}`} className="side-tab lobby-tab" onClick={() => setTab(t.id)}>
            {t.icon}<span>{t.label}</span>{t.extra}
          </button>
        ))}
      </div>
      {tab === "setup" && <div className="lobby-body" role="tabpanel" id="lobby-panel-setup" aria-labelledby="lobby-tab-setup"><Setup /></div>}
      {tab === "talk" && <div className="lobby-talk" role="tabpanel" id="lobby-panel-talk" aria-labelledby="lobby-tab-talk"><div className="lobby-talk-inner"><Chat /></div></div>}
      {tab === "table" && (
        <div className="table-area" role="tabpanel" id="lobby-panel-table" aria-labelledby="lobby-tab-table">
          <TurnTrack />
          <MediaBar />
          <Table />
        </div>
      )}
    </main>
  );
}
