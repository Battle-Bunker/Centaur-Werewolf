/**
 * Checks the card palette: every role has a colour in its team's family, no two roles are too alike, nothing is close
 * to the card back, and every tone printed on a card is readable on what it sits on. Run by the unit tests
 * (palette.test.ts); `npx tsx src/cards/validate.ts` prints the report, nearest pairs first.
 */
import { ROLES, type Team } from "../../shared/roles";
import { contrast, distance, hexToLch } from "./colour";
import { CARD_BACK, LETTER_CHIP, LIMITS, ROLE_COLOURS, TEAM_COLOUR, TEAM_REGION, cardTones } from "./palette";

export interface Problem { kind: string; text: string }

const inRegion = (hex: string, team: Team) => {
  const p = hexToLch(hex), r = TEAM_REGION[team], e = 0.012;
  const h = r.h[0] < 0 && p.h > 180 ? p.h - 360 : p.h;
  const hueOk = r.h[0] <= h + 1.5 && h <= r.h[1] + 1.5 || (r.h[0] <= 0 && p.h >= 358.5);
  return p.l >= r.l[0] - e && p.l <= r.l[1] + e && p.c >= r.c[0] - e && hueOk;
};

/** Every pair of role colours, nearest first. */
export function nearestPairs() {
  const ids = Object.keys(ROLE_COLOURS), out: { a: string; b: string; d: number }[] = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) out.push({ a: ids[i], b: ids[j], d: distance(ROLE_COLOURS[ids[i]], ROLE_COLOURS[ids[j]]) });
  return out.sort((x, y) => x.d - y.d);
}

export function validatePalette(): Problem[] {
  const out: Problem[] = [];
  for (const r of ROLES) {
    const bg = ROLE_COLOURS[r.id];
    if (!bg) { out.push({ kind: "missing", text: `${r.id} has no colour in ROLE_COLOURS` }); continue; }
    if (!inRegion(bg, r.team)) out.push({ kind: "family", text: `${r.id} ${bg} is outside the ${r.team} region` });
    const t = cardTones(r.id);
    if (contrast(t.bg, t.ink) < LIMITS.inkContrast) out.push({ kind: "ink", text: `${r.id}: silhouette on field ${contrast(t.bg, t.ink).toFixed(2)} < ${LIMITS.inkContrast}` });
    if (contrast(t.title, "#ffffff") < LIMITS.titleContrast) out.push({ kind: "title", text: `${r.id}: white on title band ${contrast(t.title, "#ffffff").toFixed(2)}` });
    if (contrast(t.band, "#ffffff") < LIMITS.bandContrast) out.push({ kind: "band", text: `${r.id}: white on description band ${contrast(t.band, "#ffffff").toFixed(2)}` });
    if (distance(bg, CARD_BACK.bg) < LIMITS.minBackDistance) out.push({ kind: "back", text: `${r.id} ${bg} is close to the card back` });
  }
  for (const id of Object.keys(ROLE_COLOURS)) if (!ROLES.some(r => r.id === id)) out.push({ kind: "stale", text: `ROLE_COLOURS has ${id}, which is not a role` });
  for (const p of nearestPairs()) if (p.d < LIMITS.minDistance) out.push({ kind: "distance", text: `${p.a} and ${p.b} are ${p.d.toFixed(1)} apart (< ${LIMITS.minDistance})` });
  for (const [team, c] of Object.entries(TEAM_COLOUR)) if (contrast(c, LETTER_CHIP) < LIMITS.letterContrast) out.push({ kind: "letter", text: `${team} letter on its chip ${contrast(c, LETTER_CHIP).toFixed(2)}` });
  return out;
}

if ((globalThis as { process?: { argv: string[] } }).process?.argv[1]?.endsWith("validate.ts")) {
  const problems = validatePalette();
  console.log(problems.length ? problems.map(p => `✗ ${p.text}`).join("\n") : "✓ palette passes");
  console.log("\nNearest pairs:\n" + nearestPairs().slice(0, 12).map(p => `  ${p.d.toFixed(1)}  ${p.a} ${ROLE_COLOURS[p.a]}  ${p.b} ${ROLE_COLOURS[p.b]}`).join("\n"));
  console.log("\nLetters on chip: " + Object.entries(TEAM_COLOUR).map(([t, c]) => `${t} ${contrast(c, LETTER_CHIP).toFixed(1)}`).join(", "));
}
