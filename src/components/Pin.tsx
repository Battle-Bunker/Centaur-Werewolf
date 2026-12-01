/** What you know about a card, pinned to it on the table: "Saw Werewolf", "Moved", "Shown Herald". */
import type { Marker } from "../app/knowledge";
import { IconEye } from "./icons";
import { RoleIcon } from "../cards/RoleIcon";

export function Pin({ m }: { m: Marker }) {
  return (
    <span className={`pin pin-${m.tone}${m.team ? ` team-${m.team}` : ""}`} title={m.title}>
      {m.role ? <RoleIcon role={m.role} /> : m.tone === "shown" ? <IconEye size={11} /> : <span className="pin-dot" />}
      {m.tone === "shown" && m.role && <IconEye size={11} />}
      <span>{m.label}</span>
    </span>
  );
}
