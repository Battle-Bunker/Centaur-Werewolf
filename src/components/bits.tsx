/** Small shared pieces: a button bound to a registry command, cards and role art, avatars, countdowns. */
import { useEffect, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from "react";
import type { CommandId } from "../../shared/commands";
import { ROLE, TEAM_NAME, type RoleId, type Team } from "../../shared/roles";
import { clock, ordinal } from "../../shared/text";
import { useApp, useCommand, useNow } from "../app/store";
import { rolesInTurn, teamShort } from "../app/teams";
import type { ActionId } from "../../shared/nightActions";
import { PAGES } from "../palette/pages";
import { CardBack, RoleIcon } from "../cards/RoleIcon";

/**
 * A button for one registry command. It is enabled exactly when the registry says the command can run, shows the
 * registry's tooltip (or the reason it cannot run), and opens the palette's page when the command needs arguments
 * that were not supplied. A command the registry marks `confirm: "inline"` asks for a second click, as the palette
 * asks for a second Enter.
 */
export function CommandButton({ id, args, children, variant = "plain", icon, showReason, className = "", disabled, ...rest }: {
  id: CommandId; args?: Record<string, unknown>; children?: ReactNode; variant?: "primary" | "plain" | "quiet" | "danger" | "secondary"; icon?: ReactNode;
  /** Show the reason it cannot run under the button, not only in its tooltip. */
  showReason?: boolean;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "id" | "onClick">) {
  const { def, can, run } = useCommand(id, args);
  const { openPalette } = useApp();
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (!armed) return; const t = setTimeout(() => setArmed(false), 5000); return () => clearTimeout(t); }, [armed]);
  if (!can.ok && can.hidden) return null;
  const needsPage = !!PAGES[id] && !args;
  const click = async () => {
    if (needsPage) return openPalette({ page: id });
    if (def.confirm === "inline" && !armed) return setArmed(true);
    setArmed(false); setBusy(true);
    await run();
    setBusy(false);
  };
  const button = (
    <button type="button" className={`btn btn-${armed ? "danger" : variant}${busy ? " is-busy" : ""} ${className}`} disabled={!can.ok || busy || disabled} title={can.ok ? def.tooltip : can.reason} data-command={id} onClick={() => void click()} {...rest}>
      {icon}
      <span>{armed ? "Click again to confirm" : (children ?? def.title)}</span>
      {def.shortcut && variant === "primary" && !armed && <kbd>{def.shortcut}</kbd>}
    </button>
  );
  if (!showReason || can.ok) return button;
  return <div className="btn-with-reason">{button}<span className="btn-reason">{can.reason}</span></div>;
}

/**
 * A card that can be face down or face up, and turns over (a 3D flip) when its face changes from hidden to shown.
 * `role === null` is face down. The face is a RoleIcon (so it previews the role in full); the back is not a role and
 * previews nothing, and neither does a face that has not turned over yet.
 */
export function Card({ role, size, className = "", label, style, flipDelay = 0, reveal = false, printed = false, team }: {
  role: RoleId | null; size?: number | string; className?: string; label?: string; style?: CSSProperties; flipDelay?: number;
  /** Start face down and turn over once shown, even if the face is already known. */
  reveal?: boolean;
  /** The printed portrait card (title, art, description, team letter) instead of the square thumbnail; `size` is its width. */
  printed?: boolean;
  /** Printed cards: the team its holder plays for, when not the card's own (shown as the card's team letter). */
  team?: Team;
}) {
  const [face, setFace] = useState<RoleId | null>(role);
  const [up, setUp] = useState(!!role && !reveal);
  useEffect(() => {
    if (role) { setFace(role); const t = setTimeout(() => setUp(true), 30 + flipDelay); return () => clearTimeout(t); }
    setUp(false);
    const t = setTimeout(() => setFace(null), 500);
    return () => clearTimeout(t);
  }, [role, flipDelay]);
  const s = size === undefined ? undefined : typeof size === "number" ? `${size}px` : size;
  return (
    <span className={`card3d${up ? " is-up" : ""}${printed ? " is-printed" : ""} ${className}`} style={{ ...(s ? (printed ? { width: s } : { width: s, height: s }) : {}), ...style }} {...(role ? {} : { role: "img", "aria-label": label ?? "Face-down card" })}>
      <span className="card3d-inner">
        <span className="card3d-face card3d-back" aria-hidden={!!role}><CardBack form={printed ? "card" : "thumb"} width="100%" /></span>
        <span className="card3d-face card3d-front" inert={!up}>{face && (printed ? <RoleIcon role={face} form="card" width="100%" team={team} label={role ? label : undefined} /> : <RoleIcon role={face} label={role ? label : undefined} />)}</span>
      </span>
    </span>
  );
}

export function TeamBadge({ team, short }: { team: Team; short?: boolean }) {
  return <span className={`team-badge team-${team}`}><span className="team-pip" aria-hidden />{short ? teamShort(team) : TEAM_NAME[team]}</span>;
}
/** The full card for a role: art, name, team and rule. */
export function RoleCard({ role, caption, children, compact, reveal }: { role: RoleId; caption?: string; children?: ReactNode; compact?: boolean; reveal?: boolean }) {
  const r = ROLE[role];
  return (
    <div className={`role-card${compact ? " is-compact" : ""}`}>
      <Card role={role} className="role-card-art" reveal={reveal} flipDelay={reveal ? 1700 : 0} printed />
      <div className="role-card-text">
        {caption && <div className="eyebrow">{caption}</div>}
        <h3>{r.name}</h3>
        <TeamBadge team={r.team} />
        {compact || r.rules.length < 260 ? <p>{compact ? r.blurb : r.rules}</p> : (
          <details className="role-rules"><summary><p>{r.blurb}</p><span className="role-rules-more">The full rule</span></summary><p>{r.rules}</p></details>
        )}
        {children}
      </div>
    </div>
  );
}

const AVATAR_TONES = ["forest", "plum", "amber", "moss", "dusk", "clay"] as const;
const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

/** A stand-in for a player's video: a printed monogram on a patterned ground, the same colours each time for a name. */
/** A player with no picture is shown by their initials: the first letters of the first and last words ("Maxim K" is "MK"). */
export function initials(name: string): string {
  const words = name.trim().split(/[\s._-]+/u).filter(Boolean);
  if (!words.length) return "?";
  const first = [...words[0]][0] ?? "?", last = words.length > 1 ? [...words[words.length - 1]][0] ?? "" : "";
  return (first + last).toUpperCase();
}
export function Avatar({ name, bot, size = "fill", image }: { name: string; bot?: boolean; size?: "fill" | "sm"; /** The player's account picture, when they have one. */ image?: string | null }) {
  const tone = AVATAR_TONES[hash(name) % AVATAR_TONES.length];
  const pattern = hash(name + "!") % 3;
  return (
    <span className={`avatar avatar-${size} tone-${tone} pat-${pattern}`} aria-hidden>
      {image && !bot ? <img className="avatar-photo" src={image} alt="" referrerPolicy="no-referrer" loading="lazy" onError={e => { e.currentTarget.hidden = true; }} /> : null}
      {bot ? <span className="avatar-mono">⚙</span> : <span className={`avatar-mono${initials(name).length > 1 ? " is-two" : ""}`}>{initials(name)}</span>}
    </span>
  );
}

/** Time left until `until`, as a ring that drains from `from`. */
export function CountdownRing({ from, until, size = 64, children, label, lowMs = 5000 }: { from: number; until: number; size?: number; /** From this much time left the ring is red. */ lowMs?: number; children?: ReactNode; label?: string }) {
  const now = useNow(200);
  const left = Math.max(0, until - now);
  const frac = until > from ? left / (until - from) : 0;
  const r = size / 2 - 3, c = 2 * Math.PI * r;
  return (
    <span className={`ring${left < lowMs ? " is-low" : ""}`} style={{ width: size, height: size }} role="timer" aria-label={`${label ?? "Time left"}: ${clock(left)}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} />
        <circle className="ring-fill" cx={size / 2} cy={size / 2} r={r} strokeDasharray={c} strokeDashoffset={c * (1 - frac)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span className="ring-body">{children}</span>
    </span>
  );
}

export { ordinal };

/** How many performing characters a night entry's heading names before it folds the rest into "+N". */
const TURN_ROLES_SHOWN = 3;
/**
 * The heading of one night entry, in the result's log and in a player's own timeline alike: the art of the action's
 * character on the rail, the action's name (the children), then who performs it. One character is named in muted
 * text; several (a group's whole membership, a stack's twins) are each named beside their own small art. It reads the
 * public deck only: who COULD act here, never who did or whether anyone did. More than three characters fold into
 * "+N", opened by a click (the tooltip lists them all).
 */
export function TurnHead({ action, deck, children }: { action: ActionId; deck: RoleId[]; children: ReactNode }) {
  const roles = rolesInTurn(action, deck);
  const [open, setOpen] = useState(false);
  const more = roles.length - TURN_ROLES_SHOWN, shown = open || more <= 0 ? roles : roles.slice(0, TURN_ROLES_SHOWN);
  const all = `Performed by: ${roles.map(r => ROLE[r].name).join(", ")}`;
  return (
    <div className="log-turn">
      {roles.length > 0 && <RoleIcon role={roles[0]} className="log-face" loading="lazy" />}
      <span className="log-turn-text">
        {children}
        {roles.length === 1 && <span className="log-who quiet small">{ROLE[roles[0]].name}</span>}
        {roles.length > 1 && (
          <span className="log-who is-many quiet small">
            {shown.map(r => <span key={r} className="log-role"><RoleIcon role={r} loading="lazy" />{ROLE[r].name}</span>)}
            {more > 0 && <button type="button" className="log-more" aria-expanded={open} aria-label={open ? "Show fewer characters" : `Show all ${roles.length} characters. ${all}`} onClick={() => setOpen(x => !x)}>{open ? "fewer" : `+${more}`}</button>}
          </span>
        )}
      </span>
    </div>
  );
}
