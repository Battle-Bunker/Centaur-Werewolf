/**
 * Tune role gradients apart. Starting from the gradients in src/cards/palette.ts (ROLE_ART), it nudges the stops of
 * the named roles (or of every role) inside their team's region until every pair is far enough apart (whole gradient
 * sampled on a 3x3 grid, and the middle colour), the silhouette reads on both stops and nothing nears the card back,
 * while staying close to the designed colours. Orientations are never changed: choose them by hand.
 *
 *     npx tsx docs/design/cards/tools/tune-gradients.ts newrole            # tune one new role against the rest
 *     npx tsx docs/design/cards/tools/tune-gradients.ts                    # tune everything (except pinned Ember-Carrier)
 *
 * It prints ROLE_ART lines; paste the ones you accept into palette.ts and run `npx tsx src/cards/validate.ts`.
 */
import { lchToHex, hexToLch, distance, contrast, mix } from "../../../../src/cards/colour";
import { sampleArt, TEAM_REGION, ROLE_ART, type RoleArt, tonesOf } from "../../../../src/cards/palette";
import { ROLE } from "../../../../shared/roles";
type L = { l: number; c: number; h: number };
const ids = Object.keys(ROLE_ART);
// Roles to tune (the rest stay as they are): the command-line arguments, or every role.
const only = process.argv.slice(2);
const movable = (id: string) => (only.length ? only.includes(id) : id !== "embercarrier");
const prim = (id: string) => ROLE[id].library === "primary";
const floorL: Record<string, number> = { centaur: 0.4, werewolf: 0.38, pyre: 0.64, loner: 0.42 };
let st: Record<string, { a: L; b: L; dir: RoleArt["dir"] }> = {};
for (const id of ids) st[id] = { a: hexToLch(ROLE_ART[id].a), b: hexToLch(ROLE_ART[id].b), dir: ROLE_ART[id].dir };
const orig = JSON.parse(JSON.stringify(st));
const norm = (h: number, team: string) => (TEAM_REGION[team as "centaur"].h[0] < 0 && h > 180 ? h - 360 : h);
const ok = (p: L, team: string) => { const r = TEAM_REGION[team as "centaur"]; const h = norm(p.h, team); return p.l >= Math.max(r.l[0], floorL[team]) && p.l <= r.l[1] && p.c >= r.c[0] && p.c <= r.c[1] && h >= r.h[0] && h <= r.h[1]; };
const hex = (p: L) => lchToHex({ ...p, h: (p.h + 360) % 360 });
const art = (id: string): RoleArt => ({ a: hex(st[id].a), b: hex(st[id].b), dir: st[id].dir });
const G = [0.1, 0.5, 0.9];
let cache = new Map<string, string[]>();
const samples = (id: string) => { let s = cache.get(id); if (!s) { const a = art(id); s = []; for (const x of G) for (const y of G) s.push(sampleArt(a, x, y)); s.push(mix(a.a, a.b, 0.5)); cache.set(id, s); } return s; };
const pairCost = (p: string, q: string) => {
  const sp = samples(p), sq = samples(q);
  let d = 0; for (let i = 0; i < 9; i++) d += distance(sp[i], sq[i]); d /= 9;
  const mid = distance(sp[9], sq[9]);
  const T = prim(p) && prim(q) ? 11 : 9;
  return Math.max(0, T - d) ** 2 + 2.5 * Math.max(0, 5.5 - mid) ** 2;
};
const selfCost = (id: string) => {
  const a = art(id); const sp = distance(a.a, a.b);
  const t = tonesOf(a, ROLE[id].team);
  let c = Math.max(0, 12 - sp) ** 2 + Math.max(0, sp - 34) ** 2;
  c += 20 * (Math.max(0, 13 - distance(a.a, "#22382c")) + Math.max(0, 13 - distance(a.b, "#22382c")));
  for (const h of [a.a, a.b]) { const q = hexToLch(h); const r = TEAM_REGION[ROLE[id].team]; if (q.c < r.c[0] + 0.005) c += 100; }
  c += 40 * (Math.max(0, 1.95 - contrast(a.a, t.ink)) + Math.max(0, 1.95 - contrast(a.b, t.ink)));
  const o = orig[id]; const dev = Math.abs(st[id].a.l - o.a.l) + Math.abs(st[id].b.l - o.b.l) + (Math.abs(st[id].a.h - o.a.h) + Math.abs(st[id].b.h - o.b.h)) / 100;
  return c + 30 * dev * dev;
};
const roleCost = (id: string) => ids.reduce((s, q) => (q === id ? s : s + pairCost(id, q)), 0) + selfCost(id);
let rng = 12345; const rand = () => ((rng = (rng * 1103515245 + 12345) % 2147483648) / 2147483648);
// clamp start into regions
for (const id of ids) for (const k of ["a", "b"] as const) { const t = ROLE[id].team; const r = TEAM_REGION[t]; const p = st[id][k]; p.l = Math.min(r.l[1], Math.max(Math.max(r.l[0], floorL[t]), p.l)); p.c = Math.min(r.c[1], Math.max(r.c[0] + 0.01, p.c)); let h = norm(p.h, t); h = Math.min(r.h[1], Math.max(r.h[0], h)); p.h = (h + 360) % 360; }
for (let it = 0; it < 16000; it++) {
  const id = ids[Math.floor(rand() * ids.length)]; if (!movable(id)) continue; const k = rand() < 0.5 ? "a" : "b"; const team = ROLE[id].team;
  const before = roleCost(id), old = { ...st[id][k] };
  const p = st[id][k]; p.l += (rand() - 0.5) * 0.06; p.c += (rand() - 0.5) * 0.03; p.h += (rand() - 0.5) * 8;
  if (!ok(p, team)) { st[id][k] = old; continue; }
  cache.delete(id);
  const after = roleCost(id);
  if (after > before) { st[id][k] = old; cache.delete(id); }
}
for (const id of ids) { const a = art(id); console.log(`  ${id}: { a: "${a.a}", b: "${a.b}", dir: "${a.dir}" },`); }
