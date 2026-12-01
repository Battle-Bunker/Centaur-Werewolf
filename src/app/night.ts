/** Where this player is in the night: planning, and for a copier, the card it copied. */
import { ROLE, type RoleId } from "../../shared/roles";
import type { View } from "./store";
import { actsAtNight, isCopier } from "./teams";

export interface MyNight {
  /** The night's planning is under way. */
  planning: boolean;
  /** The role a copier became, if it has copied. */
  became: RoleId | null;
  /** The copied role has a night action of its own to write rules for. */
  copyActs: boolean;
  /** Something of this player's night still takes a rule: their own steps, or their copy's. */
  open: boolean;
}

export function myNight(v: View): MyNight | null {
  const game = v.game, mine = game?.mine;
  if (!game || !mine) return null;
  const became = mine.status.became ?? null;
  const copyActs = !!became && !!ROLE[became] && actsAtNight(ROLE[became]) && !isCopier(became);
  return { planning: v.phase === "night", became, copyActs, open: v.context.openSteps.length > 0 || v.context.adoptOpen.length > 0 };
}
