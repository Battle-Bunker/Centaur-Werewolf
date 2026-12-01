/**
 * Role cards, drawn in code. The only image asset per role is its silhouette (src/cards/silhouettes/<role>.svg, one
 * black path); colour comes from palette.ts and every word is real text. Two forms:
 *
 * - `CardFace`: the printed card (portrait 5:7). Title band, art (the silhouette, one flat dark tone, on the role's
 *   two-colour gradient),
 *   description band, team letter bottom right. It tiers itself by its rendered width (container queries, cards.css):
 *   full at 150 px and wider; compact (no description) from 80 px; use a thumbnail below that.
 * - `thumbSrc(role)`: a square thumbnail as an image URL (the gradient, silhouette, and the team letter when drawn at 28 px or
 *   more), so it drops into any <img>. `thumbSrc(null)` is the card back.
 *
 * These are DRAWING PRIMITIVES, internal to src/cards. Feature code never imports this file: a role in icon form is
 * `RoleIcon` (RoleIcon.tsx), which always carries the full-card preview; a role in full is `RoleDetail`. The boundary
 * is enforced by boundary.test.ts.
 *
 * Sizes and rules: docs/design/avatars.md.
 */
import type { CSSProperties, Ref } from "react";
import { ROLE, TEAM_NAME, type RoleId, type Team } from "../../shared/roles";
import { CARD_BACK, LETTER_CHIP, RADIAL_REACH, TEAM_COLOUR, TEAM_LETTER, cardTones, type RoleArt } from "./palette";

type Shape = { w: number; h: number; d: string };
const RAW = import.meta.glob("./silhouettes/*.svg", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
/** Every silhouette, by role id ("_back": the card back's emblem). */
export const SILHOUETTES: Record<string, Shape> = Object.fromEntries(Object.entries(RAW).map(([file, svg]) => {
  const [, w, h] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg) ?? [];
  const d = / d="([^"]+)"/.exec(svg)?.[1] ?? "";
  return [file.replace(/^.*\/(.*)\.svg$/, "$1"), { w: Number(w), h: Number(h), d }];
}));
export const hasSilhouette = (role: RoleId) => !!SILHOUETTES[role];

const teamOf = (role: RoleId): Team => ROLE[role]?.team ?? "loner";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** The silhouette fitted into the box (x, y, size) of a 100-unit square, as SVG markup; a role without one shows its team letter. */
function figure(role: RoleId, fill: string, x: number, y: number, size: number) {
  const s = SILHOUETTES[role];
  if (!s) return `<text x="50" y="${y + size * 0.78}" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="800" font-size="${size * 0.8}" fill="${fill}">${esc(TEAM_LETTER[teamOf(role)])}</text>`;
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 ${s.w} ${s.h}" preserveAspectRatio="xMidYMid meet"><path fill="${fill}" fill-rule="evenodd" d="${s.d}"/></svg>`;
}

/** The same gradient as the card's CSS, as an SVG paint server with id "g". */
function svgGradient({ a, b, dir }: RoleArt) {
  const stops = `<stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/>`;
  if (dir === "radial") return `<radialGradient id="g" cx=".5" cy=".42" r="${RADIAL_REACH.toFixed(3)}">${stops}</radialGradient>`;
  const [x1, y1, x2, y2] = { down: [0, 0, 0, 1], right: [0, 0, 1, 0], diag: [0, 0, 1, 1], anti: [0, 1, 1, 0] }[dir];
  return `<linearGradient id="g" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops}</linearGradient>`;
}

const thumbs = new Map<string, string>();
const svgUrl = (body: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>`)}`;

/** A square thumbnail of a role (or the card back for null), as an image URL. */
export function thumbSrc(role: RoleId | null): string {
  const key = role ?? "_back";
  let url = thumbs.get(key);
  if (url) return url;
  if (!role) {
    url = svgUrl(`<rect width="100" height="100" fill="${CARD_BACK.bg}"/><rect x="7" y="7" width="86" height="86" rx="3" fill="none" stroke="${CARD_BACK.line}" stroke-opacity=".55" stroke-width="2.5"/>${figure("_back", CARD_BACK.line, 27, 27, 46)}`);
  } else {
    const t = cardTones(role), team = teamOf(role);
    // The letter is drawn only when the image is at least 28 px wide: smaller, colour and silhouette carry it.
    url = svgUrl(`<style>@media (max-width: 27.9px) { .t { display: none } }</style><defs>${svgGradient(t)}</defs><rect width="100" height="100" fill="url(#g)"/>${figure(role, t.ink, 10, 10, 80)}<g class="t"><circle cx="82" cy="82" r="14" fill="${LETTER_CHIP}" stroke="${t.letter}" stroke-width="2.5"/><text x="82" y="89.5" text-anchor="middle" font-family="system-ui,-apple-system,'Segoe UI',sans-serif" font-weight="800" font-size="21" fill="${t.letter}">${TEAM_LETTER[team]}</text></g>`);
  }
  thumbs.set(key, url);
  return url;
}

/** The team letter as a chip: a light disc, the letter in the team's colour. */
export function TeamLetter({ team, className = "" }: { team: Team; className?: string }) {
  return <span className={`team-letter ${className}`} style={{ ["--letter" as string]: TEAM_COLOUR[team], ["--chip" as string]: LETTER_CHIP }} title={TEAM_NAME[team]} aria-label={TEAM_NAME[team]}>{TEAM_LETTER[team]}</span>;
}

/** The printed card for a role. Width comes from the parent (or `width`); the height follows at 5:7. */
export function CardFace({ role, width, className = "", style, team: playsFor, label, innerRef, ...rest }: {
  role: RoleId; width?: number | string; className?: string; style?: CSSProperties;
  /** The team its holder plays for, when that is not the card's own (a bitten player): the letter shows this one. */
  team?: Team;
  /** The accessible name, instead of "name: description (team)". */
  label?: string; innerRef?: Ref<HTMLSpanElement>; title?: string;
} & { [data: `data-${string}`]: string }) {
  const r = ROLE[role];
  const t = cardTones(role), s = SILHOUETTES[role], team = playsFor ?? teamOf(role);
  const vars = { "--bg": t.mid, "--art": t.css, "--art-oklab": t.cssOklab, "--ink": t.ink, "--title": t.title, "--band": t.band, "--chars": Math.max(8, r?.name.length ?? 8), ...(width !== undefined ? { width } : {}), ...style } as CSSProperties;
  return (
    <span ref={innerRef} className={`rcard ${className}`} style={vars} role="img" aria-label={label ?? `${r?.name ?? role}: ${r?.card ?? ""} (${TEAM_NAME[team]})`} {...rest}>
      <span className="rcard-in">
        <span className="rcard-title" aria-hidden>{r?.name ?? role}</span>
        <span className="rcard-art" aria-hidden>
          {s ? <svg viewBox={`0 0 ${s.w} ${s.h}`} preserveAspectRatio="xMidYMid meet"><path fill="var(--ink)" fillRule="evenodd" d={s.d} /></svg>
            : <span className="rcard-placeholder">{TEAM_LETTER[team]}</span>}
        </span>
        <span className="rcard-band" aria-hidden><span className="rcard-desc">{r?.card}</span></span>
        <TeamLetter team={team} className="rcard-letter" />
      </span>
    </span>
  );
}

/** The back of a printed card. */
export function CardBackFace({ width, className = "" }: { width?: number | string; className?: string }) {
  const s = SILHOUETTES._back;
  return (
    <span className={`rcard rcard-back ${className}`} style={{ "--bg": CARD_BACK.bg, "--line": CARD_BACK.line, ...(width !== undefined ? { width } : {}) } as CSSProperties} role="img" aria-label="Face-down card">
      <span className="rcard-in">{s && <svg viewBox={`0 0 ${s.w} ${s.h}`} aria-hidden><path fill="var(--line)" d={s.d} /></svg>}</span>
    </span>
  );
}
