/**
 * Propose role background colours: greedy max-min sampling in OKLab inside each team's colour region, so every new
 * colour is as far as possible from every colour already taken (all teams together). Prints candidates; a person
 * then assigns them to roles in src/cards/palette.ts and runs the validator (npm test).
 *
 *     npx tsx docs/design/cards/tools/propose-palette.ts [team] [count]
 *
 * With a team and count, proposes `count` new colours for that team that keep clear of the current palette.
 */
import { distance, inGamut, lchToHex } from "../../../../src/cards/colour";
import { ROLE_COLOURS, TEAM_REGION } from "../../../../src/cards/palette";
import type { Team } from "../../../../shared/roles";

function candidates(team: Team) {
  const r = TEAM_REGION[team], out: string[] = [];
  for (let l = r.l[0]; l <= r.l[1] + 1e-9; l += 0.02)
    for (let c = r.c[0]; c <= r.c[1] + 1e-9; c += 0.01)
      for (let h = r.h[0]; h <= r.h[1] + 1e-9; h += 2.5) {
        const p = { l, c, h: (h + 360) % 360 };
        if (inGamut(p)) out.push(lchToHex(p));
      }
  return out;
}

export function propose(team: Team, n: number, taken: string[]) {
  const pool = candidates(team), picked: string[] = [];
  for (let k = 0; k < n; k++) {
    let best = "", bestD = -1;
    for (const c of pool) {
      const d = Math.min(...[...taken, ...picked].map(t => distance(c, t)), 1e9);
      if (d > bestD) { bestD = d; best = c; }
    }
    picked.push(best);
    console.log(`${team} ${best} min distance ${bestD.toFixed(1)}`);
  }
  return picked;
}

const [team, count] = process.argv.slice(2);
if (team) propose(team as Team, Number(count ?? 1), Object.values(ROLE_COLOURS));
