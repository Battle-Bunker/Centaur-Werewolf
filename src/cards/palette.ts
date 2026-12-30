/**
 * The card palette: one colour per team (the team letter) and one two-colour gradient per role, from which every
 * other tone on a card is derived (the silhouette, the title band, the description band). Validated by validate.ts in the
 * unit tests. How to colour a new role: docs/design/avatars.md, "Colours".
 */
import { ROLE, type RoleId, type Team } from "../../shared/roles";
import { contrast, hexToLch, lchToHex, mix } from "./colour";

/** The team letter's colour. Centaur indigo-blue C, Werewolf red W, Pyre (the Phoenix's team) orange-gold P, loners slate. */
export const TEAM_COLOUR: Record<Team, string> = {
  centaur: "#3b44c4",
  werewolf: "#c21f1f",
  pyre: "#b86400",
  loner: "#4a5a63",
};
/** The letter in the corner of every card. */
export const TEAM_LETTER: Record<Team, string> = { centaur: "C", werewolf: "W", pyre: "P", loner: "L" };
/** The chip the letter sits on: a light disc, so a coloured letter reads on any card and in either site theme. */
export const LETTER_CHIP = "#fbf6ea";
/** The face-down card: the site's forest ink with a cream emblem, a neutral far from every role colour. */
export const CARD_BACK = { bg: "#22382c", ink: "#3a5646", line: "#d9cba4" };

/**
 * Where a team's colours may lie, in OKLCH (lightness 0-1, chroma, hue in degrees; a negative hue wraps below 360).
 * Centaur: indigo to blue. Werewolf: crimson, scarlet, rose, magenta-red, wine (never brown or tan). Pyre: orange,
 * gold, yellow. Loners: sea-glass greys.
 */
export const TEAM_REGION: Record<Team, { l: [number, number]; c: [number, number]; h: [number, number] }> = {
  centaur: { l: [0.28, 0.88], c: [0.05, 0.21], h: [242, 304] },
  werewolf: { l: [0.24, 0.78], c: [0.12, 0.23], h: [-10, 30] },
  pyre: { l: [0.62, 0.95], c: [0.12, 0.2], h: [48, 100] },
  loner: { l: [0.42, 0.76], c: [0.02, 0.07], h: [185, 220] },
};

/**
 * How the two colours run across the art. down: top to bottom; right: left to right; diag: top-left to
 * bottom-right; anti: bottom-left to top-right (rising); radial: from a glow just above the centre outwards.
 */
export type Dir = "down" | "right" | "diag" | "anti" | "radial";
/** A role's art field: a smooth two-stop gradient from `a` to `b`, both in its team's family. */
export interface RoleArt { a: string; b: string; dir: Dir }

/**
 * Each role's gradient. A shadow twin takes its TRUE team's family but echoes its original's orientation (Sage,
 * Moonsage and Hollow Sage are all radial; Herder and its twins all run down), so a twin pair reads as related. The
 * primary-library roles have the most distinct pairs. Werewolves proper take the hottest reds; allies roses and wines.
 */
export const ROLE_ART: Record<RoleId, RoleArt> = {
  // Centaur team: indigo to blue
  centaur: { a: "#357aff", b: "#5442cf", dir: "down" },
  sage: { a: "#996afc", b: "#3632a4", dir: "radial" },
  rustler: { a: "#60b4ff", b: "#1f60d8", dir: "diag" },
  sentry: { a: "#7eaed9", b: "#313f95", dir: "right" },
  pickpocket: { a: "#674b9f", b: "#a398e4", dir: "diag" },
  herder: { a: "#b8d4fc", b: "#6c6dfd", dir: "down" },
  drover: { a: "#0276d4", b: "#334679", dir: "anti" },
  echo: { a: "#998afb", b: "#7f9dbe", dir: "right" },
  herald: { a: "#96baff", b: "#6a52e3", dir: "right" },
  notary: { a: "#5b6a8e", b: "#561db1", dir: "down" },
  farrier: { a: "#7c9bbc", b: "#556a93", dir: "diag" },
  cutpurse: { a: "#52496e", b: "#9d63e3", dir: "anti" },
  drifter: { a: "#9bd2ff", b: "#7399dd", dir: "right" },
  latecomer: { a: "#6e6d94", b: "#424a6f", dir: "radial" },
  chiron: { a: "#7086fe", b: "#743dba", dir: "anti" },
  signet: { a: "#c1b9e6", b: "#ab6bf8", dir: "diag" },
  gleaner: { a: "#c6d5ff", b: "#b6a5fe", dir: "down" },
  wrangler: { a: "#0280fe", b: "#2e34a3", dir: "right" },
  matchmaker: { a: "#4aa3ff", b: "#1d4f9a", dir: "anti" },
  stablemate: { a: "#8c71b8", b: "#004ec7", dir: "right" },
  nomad: { a: "#7494b1", b: "#553a86", dir: "anti" },
  ostler: { a: "#0160b6", b: "#aebfef", dir: "diag" },
  stalwart: { a: "#c1bbf1", b: "#7a38c4", dir: "down" },
  apprentice: { a: "#c698ff", b: "#5841cb", dir: "radial" },
  bellwether: { a: "#3887bd", b: "#8c69fa", dir: "right" },
  outrider: { a: "#02519b", b: "#5fbbff", dir: "right" },
  assayer: { a: "#8093d7", b: "#b8c2f3", dir: "right" },
  picket: { a: "#223e72", b: "#aea4de", dir: "anti" },
  showpony: { a: "#9ec9f3", b: "#5a73c4", dir: "radial" },
  scapegoat: { a: "#4b66de", b: "#264c80", dir: "down" },
  turncoat: { a: "#4053c7", b: "#038de5", dir: "diag" },
  // Werewolf team: wolves
  werewolf: { a: "#f6342b", b: "#920102", dir: "down" },
  biter: { a: "#fe3d5f", b: "#af021f", dir: "anti" },
  glamour: { a: "#f13fa2", b: "#900e5e", dir: "diag" },
  moonthief: { a: "#791c2d", b: "#c44969", dir: "down" },
  tracker: { a: "#dd052b", b: "#840025", dir: "right" },
  eavesdropper: { a: "#8b014b", b: "#e01266", dir: "right" },
  mirage: { a: "#ff6fba", b: "#f22a63", dir: "diag" },
  hollowsage: { a: "#a70262", b: "#781831", dir: "radial" },
  denkeeper: { a: "#741d4b", b: "#e382b2", dir: "anti" },
  duncentaur: { a: "#be5b4e", b: "#963549", dir: "down" },
  duskrustler: { a: "#be057c", b: "#7e0151", dir: "diag" },
  // Werewolf team: allies
  stalkinghorse: { a: "#dd7879", b: "#953758", dir: "anti" },
  whisperer: { a: "#c26694", b: "#7b1c4e", dir: "right" },
  forger: { a: "#943859", b: "#f893bc", dir: "diag" },
  spooker: { a: "#ff806e", b: "#d60205", dir: "anti" },
  wisp: { a: "#fe929d", b: "#c24e7f", dir: "radial" },
  mistweaver: { a: "#f693c1", b: "#be067a", dir: "down" },
  fogbank: { a: "#ff9591", b: "#ff586f", dir: "right" },
  poacher: { a: "#ab3f32", b: "#7f1007", dir: "down" },
  counterfeiter: { a: "#ff62b6", b: "#b30154", dir: "anti" },
  hush: { a: "#ff73bb", b: "#822859", dir: "radial" },
  moonsage: { a: "#ff7d81", b: "#b80054", dir: "radial" },
  paleherald: { a: "#fe968d", b: "#ac4a49", dir: "right" },
  strayherder: { a: "#ed7868", b: "#aa4335", dir: "down" },
  greyherder: { a: "#ff698e", b: "#82013f", dir: "down" },
  horsethief: { a: "#bb4f42", b: "#982a2a", dir: "anti" },
  strayoutrider: { a: "#8f0702", b: "#f9756e", dir: "right" },
  palefoal: { a: "#e16aa7", b: "#ff87b4", dir: "radial" },
  blinkered: { a: "#98130e", b: "#f67d9e", dir: "radial" },
  whelp: { a: "#ff958b", b: "#df0150", dir: "down" },
  // The Pyre: orange, gold and yellow
  phoenix: { a: "#e16502", b: "#eb980b", dir: "anti" },
  kindler: { a: "#ffec85", b: "#c98734", dir: "down" },
  lure: { a: "#fde554", b: "#d6bd04", dir: "radial" },
  embercarrier: { a: "#f1840b", b: "#f9c647", dir: "right" },
  falsewitness: { a: "#eaca01", b: "#c37b06", dir: "diag" },
  heavyhand: { a: "#c17925", b: "#bca504", dir: "diag" },
  heir: { a: "#ffe67e", b: "#ffb06b", dir: "radial" },
  brander: { a: "#c2aa2c", b: "#fae786", dir: "down" },
  stoker: { a: "#ef9441", b: "#dd7632", dir: "radial" },
  firefly: { a: "#ec9234", b: "#fbb538", dir: "down" },
  // Loners
  cuckoo: { a: "#78bbbd", b: "#598994", dir: "diag" },
  oxpecker: { a: "#63908c", b: "#41595c", dir: "down" },
  oldnag: { a: "#536a71", b: "#879ca2", dir: "down" },
  gadfly: { a: "#547f8a", b: "#9cb6b6", dir: "right" },
  // The One Night Ultimate Werewolf matches (shared/onu.ts), each in its own team's region
  stargazer: { a: "#034c7c", b: "#3025a8", dir: "anti" },
  dewreader: { a: "#adcbf3", b: "#6c6484", dir: "right" },
  brumby: { a: "#9154d9", b: "#60109e", dir: "anti" },
  nightmare: { a: "#2c3193", b: "#5e0fa1", dir: "radial" },
  daymare: { a: "#1143b3", b: "#9bb9f4", dir: "down" },
  groom: { a: "#c2b1f6", b: "#5c5373", dir: "radial" },
  yearling: { a: "#51436d", b: "#b3a6c8", dir: "radial" },
  warder: { a: "#bda4ff", b: "#8c66f5", dir: "radial" },
  moonstruck: { a: "#2190f9", b: "#76c4fe", dir: "down" },
  yokemate: { a: "#b384f8", b: "#d4c8fe", dir: "down" },
  torchbearer: { a: "#597993", b: "#b8dbfe", dir: "down" },
  mule: { a: "#5b2c8b", b: "#ad85ff", dir: "radial" },
  sire: { a: "#e45358", b: "#f59283", dir: "right" },
  keeneye: { a: "#f7505b", b: "#8a0132", dir: "radial" },
  sleeper: { a: "#7b004a", b: "#c74d84", dir: "radial" },
};

/** A radial gradient reaches its second colour this far from its centre (a share of the card's width): 78% of the way to the farthest corner. */
export const RADIAL_REACH = 0.78 * Math.hypot(0.5, 0.58);

/** The CSS for a gradient (interpolated in OKLab where the browser can, so the middle never goes muddy). */
export function gradientCss({ a, b, dir }: RoleArt, space = ""): string {
  const s = space ? `in ${space} ` : "";
  if (dir === "radial") return `radial-gradient(${s}circle at 50% 42%, ${a} 0%, ${b} 78%)`;
  const angle = { down: 180, right: 90, diag: 135, anti: 45 }[dir];
  return `linear-gradient(${s}${angle}deg, ${a}, ${b})`;
}
/** The gradient's colour at a point (x, y in 0..1 from the top left) of a square field. */
export function sampleArt({ a, b, dir }: RoleArt, x: number, y: number): string {
  const t = dir === "down" ? y : dir === "right" ? x : dir === "diag" ? (x + y) / 2 : dir === "anti" ? (x + 1 - y) / 2 : Math.min(1, Math.hypot(x - 0.5, y - 0.42) / RADIAL_REACH);
  return mix(a, b, t);
}

/** Every colour a card is printed in. */
export interface CardTones extends RoleArt {
  /** The middle of the gradient: the flat colour a card falls back to and the colour it reads as from afar. */
  mid: string;
  /** The silhouette: one flat darker tone that reads against BOTH ends of the gradient. */
  ink: string;
  /** The title band (white type): a deep tone of the first colour. */
  title: string;
  /** The description band (white type; the team letter's chip sits on it): a deeper tone of the second colour. */
  band: string;
  /** The team letter. */
  letter: string;
  /** The art field as CSS, plain and in OKLab. */
  css: string;
  cssOklab: string;
}

/**
 * The validator's limits. Distances are OKLab x 100 (about 2 is just noticeable). `minDistance` is between two
 * roles' whole gradients (sampled on a 3x3 grid, so a different orientation counts); `minMidDistance` between their
 * middle colours (what is left of a card at 20 px).
 */
export const LIMITS = { minDistance: 8, minMidDistance: 4, minSpread: 6, maxSpread: 38, minBackDistance: 12, inkContrast: 1.9, titleContrast: 4.5, bandContrast: 7, letterContrast: 3 };

/** Yellow darkened goes olive: a darker tone of a yellow (hue 72-115) takes an amber hue instead. */
const warm = (h: number) => (h > 72 && h < 115 ? 66 : h);
/**
 * One flat tone darker than both stops, darkened until it reads against both. Its hue is the darker stop's, so a
 * yellow-to-orange field gets a deep ember silhouette rather than an olive one.
 */
function inkFor(a: string, b: string) {
  const [pa, pb] = [hexToLch(a), hexToLch(b)], darker = pa.l <= pb.l ? pa : pb;
  const m = { c: (pa.c + pb.c) / 2, h: warm(darker.h) }, dark = darker.l;
  for (let l = dark - 0.06; l >= 0.1; l -= 0.005) {
    const hex = lchToHex({ l, c: m.c * (0.55 + l * 0.6), h: m.h });
    if (contrast(a, hex) >= LIMITS.inkContrast + 0.08 && contrast(b, hex) >= LIMITS.inkContrast + 0.08) return hex;
  }
  return lchToHex({ l: 0.1, c: m.c * 0.4, h: m.h });
}
/** A tone of a colour's hue at a fixed lightness (for the bands, so white type always reads). */
const at = (hex: string, l: number, c = 0.75) => { const p = hexToLch(hex); return lchToHex({ l, c: Math.min(p.c * c, 0.16), h: warm(p.h) }); };

/** The tones of a gradient. */
export function tonesOf(art: RoleArt, team: Team): CardTones {
  return { ...art, mid: mix(art.a, art.b, 0.5), ink: inkFor(art.a, art.b), title: at(art.a, 0.4), band: at(art.b, 0.29, 0.65), letter: TEAM_COLOUR[team], css: gradientCss(art), cssOklab: gradientCss(art, "oklab") };
}

const FALLBACK: RoleArt = { a: "#8a939b", b: "#5f6870", dir: "down" };
const cache = new Map<RoleId, CardTones>();
/** The tones of a role's card; an unknown role gets a plain grey. */
export function cardTones(role: RoleId): CardTones {
  let t = cache.get(role);
  if (!t) {
    t = tonesOf(ROLE_ART[role] ?? FALLBACK, ROLE[role]?.team ?? "loner");
    cache.set(role, t);
  }
  return t;
}
