/**
 * Checks the card palette: every role has a gradient in its team's family, no two roles look alike (whole gradient,
 * orientation included, and the middle colour that is all a 20 px thumbnail keeps), nothing is close to the card back,
 * each gradient is visible but calm, and every tone printed on a card is readable on what it sits on. Run by the unit
 * tests (palette.test.ts); `npx tsx src/cards/validate.ts` prints the report, nearest pairs first.
 */
import { ROLES, type Team } from "../../shared/roles";
import { contrast, distance, hexToLch } from "./colour";
import { CARD_BACK, LETTER_CHIP, LIMITS, ROLE_ART, TEAM_COLOUR, TEAM_REGION, cardTones, sampleArt, type RoleArt } from "./palette";

export interface Problem { kind: string; text: string }

const inRegion = (hex: string, team: Team) => {
  const p = hexToLch(hex), r = TEAM_REGION[team], e = 0.012;
  const h = r.h[0] < 0 && p.h > 180 ? p.h - 360 : p.h;
  return p.l >= r.l[0] - e && p.l <= r.l[1] + e && p.c >= r.c[0] - e && h >= r.h[0] - 1.5 && h <= r.h[1] + 1.5;
};

const GRID = [0.1, 0.5, 0.9];
/** How different two gradients look: the mean OKLab distance over a 3x3 grid of points, so direction counts. */
export function artDistance(x: RoleArt, y: RoleArt) {
  let sum = 0;
  for (const gx of GRID) for (const gy of GRID) sum += distance(sampleArt(x, gx, gy), sampleArt(y, gx, gy));
  return sum / 9;
}

/** Every pair of roles, nearest first, by whole gradient and by middle colour. */
export function nearestPairs() {
  const ids = Object.keys(ROLE_ART), out: { a: string; b: string; d: number; mid: number }[] = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const [p, q] = [ids[i], ids[j]];
    out.push({ a: p, b: q, d: artDistance(ROLE_ART[p], ROLE_ART[q]), mid: distance(cardTones(p).mid, cardTones(q).mid) });
  }
  return out.sort((x, y) => x.d - y.d);
}

/**
 * Pairs allowed to sit closer than LIMITS.minDistance / minMidDistance. The Werewolf, Centaur, Pyre and loner colour families
 * are full: no gradient for these extended-library cards (added 14 and 23 Dec 2026) clears every other card of its team, so
 * they rely on their silhouettes to tell them apart. Keep this list short; never pair two primary-library cards.
 */
export const ACCEPTED_NEAR: [string, string][] = [
  ["duncentaur", "horsethief"], ["moonthief", "horsethief"], ["poacher", "horsethief"], ["tracker", "horsethief"],
  ["matchmaker", "turncoat"], ["matchmaker", "outrider"], ["cuckoo", "gadfly"],
  ["poacher", "keeneye"], ["hollowsage", "keeneye"], ["whisperer", "sleeper"],
  ["fogbank", "palefoal"], ["moonthief", "palefoal"], ["poacher", "palefoal"], ["drifter", "assayer"], ["drover", "scapegoat"], ["embercarrier", "firefly"], ["falsewitness", "firefly"],
  ["pickpocket", "showpony"], ["picket", "showpony"], ["sentry", "showpony"], ["greyherder", "blinkered"], ["keeneye", "blinkered"], ["echo", "showpony"], ["stalkinghorse", "blinkered"], ["strayoutrider", "blinkered"],
  ["sentry", "picket"], ["nomad", "picket"], ["kindler", "brander"], ["phoenix", "stoker"], ["lure", "brander"], ["firefly", "brander"], ["embercarrier", "brander"], ["notary", "daymare"], ["bellwether", "daymare"], ["outrider", "daymare"],
];
const accepted = (a: string, b: string) => ACCEPTED_NEAR.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

export function validatePalette(): Problem[] {
  const out: Problem[] = [];
  for (const r of ROLES) {
    const art = ROLE_ART[r.id];
    if (!art) { out.push({ kind: "missing", text: `${r.id} has no gradient in ROLE_ART` }); continue; }
    for (const stop of [art.a, art.b]) if (!inRegion(stop, r.team)) out.push({ kind: "family", text: `${r.id} ${stop} is outside the ${r.team} region` });
    const spread = distance(art.a, art.b);
    if (spread < LIMITS.minSpread) out.push({ kind: "spread", text: `${r.id}: its two colours are too alike to read as a gradient (${spread.toFixed(1)})` });
    if (spread > LIMITS.maxSpread) out.push({ kind: "spread", text: `${r.id}: its two colours are too far apart (${spread.toFixed(1)})` });
    const t = cardTones(r.id);
    for (const stop of [art.a, art.b]) {
      if (contrast(stop, t.ink) < LIMITS.inkContrast) out.push({ kind: "ink", text: `${r.id}: silhouette on ${stop} ${contrast(stop, t.ink).toFixed(2)} < ${LIMITS.inkContrast}` });
      if (distance(stop, CARD_BACK.bg) < LIMITS.minBackDistance) out.push({ kind: "back", text: `${r.id} ${stop} is close to the card back` });
    }
    if (contrast(t.title, "#ffffff") < LIMITS.titleContrast) out.push({ kind: "title", text: `${r.id}: white on title band ${contrast(t.title, "#ffffff").toFixed(2)}` });
    if (contrast(t.band, "#ffffff") < LIMITS.bandContrast) out.push({ kind: "band", text: `${r.id}: white on description band ${contrast(t.band, "#ffffff").toFixed(2)}` });
  }
  for (const id of Object.keys(ROLE_ART)) if (!ROLES.some(r => r.id === id)) out.push({ kind: "stale", text: `ROLE_ART has ${id}, which is not a role` });
  for (const p of nearestPairs()) {
    if (accepted(p.a, p.b)) continue;
    if (p.d < LIMITS.minDistance) out.push({ kind: "distance", text: `${p.a} and ${p.b} look alike: gradients ${p.d.toFixed(1)} apart (< ${LIMITS.minDistance})` });
    if (p.mid < LIMITS.minMidDistance) out.push({ kind: "mid", text: `${p.a} and ${p.b} have middle colours ${p.mid.toFixed(1)} apart (< ${LIMITS.minMidDistance})` });
  }
  for (const [team, c] of Object.entries(TEAM_COLOUR)) if (contrast(c, LETTER_CHIP) < LIMITS.letterContrast) out.push({ kind: "letter", text: `${team} letter on its chip ${contrast(c, LETTER_CHIP).toFixed(2)}` });
  return out;
}

if ((globalThis as { process?: { argv: string[] } }).process?.argv[1]?.endsWith("validate.ts")) {
  const problems = validatePalette();
  console.log(problems.length ? problems.map(p => `✗ ${p.text}`).join("\n") : "✓ palette passes");
  const pairs = nearestPairs();
  console.log("\nNearest gradients:\n" + pairs.slice(0, 10).map(p => `  ${p.d.toFixed(1)} (mid ${p.mid.toFixed(1)})  ${p.a}  ${p.b}`).join("\n"));
  console.log("\nNearest middle colours:\n" + [...pairs].sort((x, y) => x.mid - y.mid).slice(0, 8).map(p => `  ${p.mid.toFixed(1)} (gradient ${p.d.toFixed(1)})  ${p.a}  ${p.b}`).join("\n"));
  console.log("\nLetters on chip: " + Object.entries(TEAM_COLOUR).map(([t, c]) => `${t} ${contrast(c, LETTER_CHIP).toFixed(1)}`).join(", "));
}
