/**
 * RoleIcon: THE way to show a role in icon form, anywhere in the app. A square thumbnail (pins, chips, log headings,
 * seat and centre cards, the deck builder, the night order…) or a small portrait card (the gallery grid, your own
 * card in the side panel, the front page's fan).
 *
 * Every RoleIcon has the preview: hovering it, focusing it, long-pressing it or (where it is not inside a button)
 * tapping it shows the role's full card with the complete description of what the card does. That is not a prop and
 * cannot be turned off: the icon carries `data-role-icon`, and one document-level layer (rolePreview.tsx), installed
 * when this module loads, does the rest. There is no escape hatch; the full form itself is `RoleDetail`.
 *
 * The preview shows the public definition of the character only. A face-down card is `CardBack`: it is not a role,
 * has no `data-role-icon`, and previews nothing.
 *
 * Feature code imports role art from here (and RoleDetail) and from nowhere else: the drawing primitives in
 * RoleArt.tsx are internal to src/cards (boundary.test.ts fails the build otherwise). See docs/design/avatars.md.
 */
import type { CSSProperties } from "react";
import { ROLE, TEAM_NAME, type RoleId, type Team } from "../../shared/roles";
import { CardBackFace, CardFace, thumbSrc } from "./RoleArt";
import { CONTROL, ICON_ATTR, installRolePreview } from "./rolePreview";

installRolePreview();

/** A team's letter chip. A team is not a role: it previews nothing. */
export { TeamLetter } from "./RoleArt";

/** An icon that is not inside a control is a tab stop of its own, so the keyboard reaches its preview. */
const reach = (el: HTMLElement | null) => { if (el && !el.closest(CONTROL)) el.tabIndex = 0; };

interface Common {
  className?: string; style?: CSSProperties;
  /**
   * The start of the accessible name, when the place says more than the role's name ("Centre 2: Sage", "Dealt Sage").
   * The team is always added. There is no native tooltip on a role icon, or on anything around one: its tooltip
   * is the preview, and what the PLACE means is said in words beside it or here (docs/design/avatars.md, section 9).
   */
  label?: string;
}
type Props = Common & { role: RoleId } & (
  /** thumb (the default): the square thumbnail, an <img>; `size` in px (or leave it to the place's CSS). */
  | { form?: "thumb"; size?: number; loading?: "lazy" | "eager"; width?: undefined; team?: undefined }
  /** card: the portrait card, which tiers itself by its width (compact under 150 px); `width` or the place's CSS. */
  | {
    form: "card"; width?: number | string; size?: undefined; loading?: undefined;
    /** The team its holder plays for, when that is not the card's own (a bitten player): the card's letter shows it. The preview stays the card's public definition. */
    team?: Team;
  });

export function RoleIcon({ role, form = "thumb", size, width, className = "", style, label, loading, team }: Props) {
  const r = ROLE[role];
  const name = `${label ?? r?.name ?? role} (${TEAM_NAME[team ?? r?.team ?? "loner"]})`;
  const mark = { [ICON_ATTR]: role };
  if (form === "card") return <CardFace role={role} width={width} team={team} className={`role-icon ${className}`} style={style} label={name} innerRef={reach} {...mark} />;
  return <img ref={reach} {...mark} className={`role-icon ${className}`} src={thumbSrc(role)} alt={name} width={size} height={size} style={style} loading={loading} draggable={false} />;
}

/** A face-down card: the back, as a thumbnail or a portrait card. Not a role: it has no preview. */
export function CardBack({ form = "thumb", size, width, className = "", style }: { form?: "thumb" | "card"; size?: number; width?: number | string; className?: string; style?: CSSProperties }) {
  if (form === "card") return <CardBackFace width={width} className={className} />;
  return <img className={className} src={thumbSrc(null)} alt="" width={size} height={size} style={style} draggable={false} />;
}
