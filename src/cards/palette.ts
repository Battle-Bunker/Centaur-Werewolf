/**
 * The card palette: one colour per team (the team letter) and one background colour per role, from which every other
 * tone on a card is derived (the silhouette, the title band, the description band). Validated by validate.ts in the
 * unit tests. How to colour a new role: docs/design/avatars.md, "Colours".
 */
import { ROLE, type RoleId, type Team } from "../../shared/roles";
import { contrast, hexToLch, lchToHex } from "./colour";

/** The team letter's colour. Centaur purple, Werewolf red, Pyre (the Phoenix's team) orange, loners slate. */
export const TEAM_COLOUR: Record<Team, string> = {
  centaur: "#6b2fb3",
  werewolf: "#c21f1f",
  pyre: "#c95a08",
  loner: "#4a5a63",
};
/** The letter in the corner of every card. */
export const TEAM_LETTER: Record<Team, string> = { centaur: "C", werewolf: "W", pyre: "P", loner: "L" };
/** The chip the letter sits on: a light disc, so a coloured letter reads on any card and in either site theme. */
export const LETTER_CHIP = "#fbf6ea";
/** The face-down card: the site's forest ink with a cream emblem, a neutral far from every role colour. */
export const CARD_BACK = { bg: "#22382c", ink: "#3a5646", line: "#d9cba4" };

/** Where a team's role colours may lie, in OKLCH (lightness 0-1, chroma, hue in degrees). The proposal tool samples it. */
export const TEAM_REGION: Record<Team, { l: [number, number]; c: [number, number]; h: [number, number] }> = {
  centaur: { l: [0.42, 0.74], c: [0.08, 0.2], h: [282, 328] },
  werewolf: { l: [0.4, 0.74], c: [0.08, 0.21], h: [0, 38] },
  pyre: { l: [0.6, 0.84], c: [0.1, 0.18], h: [44, 82] },
  loner: { l: [0.5, 0.66], c: [0.02, 0.05], h: [190, 230] },
};

/**
 * Each role's background colour, in its team's family. A shadow twin takes its TRUE team's family (the card shows the
 * team letter anyway). Werewolves proper (the `wolf` tag) take the deeper and hotter reds; their human allies the
 * roses, corals and rusts.
 */
export const ROLE_COLOURS: Record<RoleId, string> = {
  // Werewolf team: wolves
  werewolf: "#c8302c",
  biter: "#f04162",
  glamour: "#ce1f6a",
  moonthief: "#6a3446",
  tracker: "#a8260d",
  eavesdropper: "#950e4f",
  mirage: "#fb5c99",
  hollowsage: "#821e00",
  duncentaur: "#844d3c",
  duskrustler: "#8e3645",
  // Werewolf team: allies
  stalkinghorse: "#be8171",
  whisperer: "#9b4b66",
  forger: "#b4144a",
  spooker: "#fe825d",
  wisp: "#f4839b",
  mistweaver: "#c88a9c",
  fogbank: "#dd9782",
  poacher: "#a05843",
  counterfeiter: "#de708d",
  hush: "#c85e83",
  moonsage: "#ff6365",
  paleherald: "#da6d5d",
  strayherder: "#e94211",
  greyherder: "#aa6f5d",
  // Centaur team
  centaur: "#7746c6",
  sage: "#5921ac",
  herald: "#9e60e8",
  notary: "#5b5b9a",
  rustler: "#a83fb8",
  farrier: "#837fb4",
  cutpurse: "#86068a",
  pickpocket: "#b36bc5",
  drifter: "#a1a3e9",
  herder: "#905e9d",
  latecomer: "#61377d",
  sentry: "#7268f2",
  chiron: "#8e3e8f",
  signet: "#d68cd5",
  gleaner: "#ce79fd",
  echo: "#9882f9",
  drover: "#754d75",
  // The Pyre
  phoenix: "#e67502",
  kindler: "#fa960b",
  lure: "#ffbe33",
  falsewitness: "#a4780f",
  embercarrier: "#c46110",
  heavyhand: "#ca9415",
  heir: "#fdb081",
  // Loners
  cuckoo: "#6e9c99",
  oxpecker: "#4b7875",
};

/** Every colour a card is printed in. */
export interface CardTones {
  /** The art field. */
  bg: string;
  /** The silhouette: a darker tone of the field. */
  ink: string;
  /** The title band (white type). */
  title: string;
  /** The description band (white type; the team letter's chip sits on it). */
  band: string;
  /** The team letter. */
  letter: string;
}

/** The silhouette must stand this far from its field (WCAG contrast ratio), and the bands this far from white type. */
export const LIMITS = { minDistance: 5.5, minBackDistance: 12, inkContrast: 2.0, titleContrast: 4.5, bandContrast: 7, letterContrast: 3 };

/** A darker tone of `bg`, same hue, darkened until it reaches `ratio` against it (or the floor). */
function darker(bg: string, ratio: number, start: number, floor = 0.12) {
  const p = hexToLch(bg);
  for (let l = p.l - start; l >= floor; l -= 0.005) {
    const hex = lchToHex({ l, c: p.c * (0.6 + l), h: p.h });
    if (contrast(bg, hex) >= ratio) return hex;
  }
  return lchToHex({ l: floor, c: p.c * 0.5, h: p.h });
}
/** A tone of `bg`'s hue at a fixed lightness (for the bands, so white type always reads). */
const at = (bg: string, l: number, c = 0.75) => { const p = hexToLch(bg); return lchToHex({ l, c: Math.min(p.c * c, 0.16), h: p.h }); };

/** The tones of one background colour. */
export function tonesOf(bg: string, team: Team): CardTones {
  return { bg, ink: darker(bg, LIMITS.inkContrast + 0.15, 0.12), title: at(bg, 0.42), band: at(bg, 0.3, 0.6), letter: TEAM_COLOUR[team] };
}

const cache = new Map<RoleId, CardTones>();
/** The tones of a role's card; an unknown role gets its team's neutral (or a plain grey). */
export function cardTones(role: RoleId): CardTones {
  let t = cache.get(role);
  if (!t) {
    const team = ROLE[role]?.team ?? "loner";
    t = tonesOf(ROLE_COLOURS[role] ?? "#7d8790", team);
    cache.set(role, t);
  }
  return t;
}
