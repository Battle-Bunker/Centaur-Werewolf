/** What you know about a card, pinned to it on the table: "Saw Werewolf", "Moved", "Shown Herald". */
import type { Marker } from "../app/knowledge";
import { IconEye } from "./icons";
import { RoleIcon } from "../cards/RoleIcon";

export function Pin({ m }: { m: Marker }) {
  const cls = `pin pin-${m.tone}${m.team ? ` team-${m.team}` : ""}`;
  return (
    // A pin that shows a role has that role's preview as its tooltip, and no native one (what the pin means is in the
    // seat's accessible name and under "What you know"); a pin without a role keeps the sentence as its tooltip.
    m.role ? (
      <span className={cls}>
        <RoleIcon role={m.role} label={m.title} />
        {m.tone === "shown" && <IconEye size={11} />}
        <span>{m.label}</span>
      </span>
    ) : (
      <span className={cls} title={m.title}>
        {m.tone === "shown" ? <IconEye size={11} /> : <span className="pin-dot" />}
        <span>{m.label}</span>
      </span>
    )
  );
}
