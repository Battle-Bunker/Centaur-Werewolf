/**
 * Dealing model tiers by team, at the end of the night (docs/balance/SKILL.md).
 *
 * Gym nights are drawn, not chosen, so no model has played yet when the day begins. That is the moment to say who is
 * clever: the teams are final (every swap, copy and bite is done) and nobody has spoken. `next` starts the game, waits for
 * dawn, reads the teams here, and only then says which model plays which seat.
 */
import { execFileSync } from "node:child_process";
import { heldRoles, isPhoenix, resolveVote, type GameState } from "../../shared/engine.ts";
import type { Arm, Tier } from "../balance/skill.ts";

/** How the campaign skews: every `every`-th draw of a roster is played skewed, `blocks` times round its teams. */
export interface Skew { every: number; blocks?: number; pairs?: [Tier, Tier][] }
export const TEAM_ORDER = ["centaur", "werewolf", "pyre"];
export const isSkewed = (skew: Skew | undefined, draw: number) => !!skew && draw % skew.every === 0;
/** Strong and weak tier of a skewed draw: the campaign's pairs in turn, one pair for all games of a draw. */
export const pairOf = (skew: Skew, draw: number): [Tier, Tier] => { const ps = skew.pairs ?? [["opus", "haiku"]]; return ps[(draw / skew.every - 1) % ps.length]; };
/** The teams whose turn it can be: those with a player, in a fixed order. Fewer than two leave nothing to compare. */
export const armTeams = (seats: readonly string[]) => { const ts = TEAM_ORDER.filter(t => seats.includes(t)); return ts.length > 1 ? ts : []; };
/** The team to favour in replay `r` of a draw: one of those favoured least so far. `r` keeps workers who ask at the same moment apart. */
export function nextArm(teams: string[], favoured: string[], r: number): string {
  const n = (t: string) => favoured.filter(x => x === t).length, least = Math.min(...teams.map(n)), open = teams.filter(t => n(t) === least);
  const turn = teams[(r - 1) % teams.length];
  return open.includes(turn) ? turn : open[(r - 1) % open.length];
}
export const tiersFor = (seats: readonly string[], arm: Arm): Tier[] => seats.map(t => (t === arm.team ? arm.strong : arm.weak));

/** Each seat's team as the night left it: the team it would count for if the vote were held now. */
export const teamsOfState = (s: GameState): string[] => resolveVote(heldRoles(s), s.dealt.map(() => null), { bitten: s.bitten, marks: s.marks, held: s.inst, phoenix: s.inst.map(i => isPhoenix(s, i)), rules: s.rules }).teams;
/** The teams of a running local game once its night is over; null before. Reads the local backend's own table. */
export function dawnTeams(code: string, cwd: string): string[] | null {
  const env = { ...process.env, CONVEX_AGENT_MODE: "anonymous" } as Record<string, string | undefined>; delete env.CONVEX_DEV_DEPLOY_KEY; delete env.CONVEX_DEPLOY_KEY; // never a cloud deployment
  const out = execFileSync("npx", ["convex", "data", "rooms", "--limit", "60", "--order", "desc", "--format", "jsonl"], { cwd, env: env as NodeJS.ProcessEnv, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });
  for (const l of out.split("\n")) if (l.startsWith("{")) { const room = JSON.parse(l) as { code: string; phase: string; game?: { state: GameState } }; if (room.code === code) return room.game && ["day", "vote", "ended"].includes(room.phase) ? teamsOfState(room.game.state) : null; }
  return null;
}
