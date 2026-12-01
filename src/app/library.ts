/**
 * Whether this viewer is browsing the full card library or only the primary set (shared/roles.ts `library`). One
 * remembered choice for the deck builder, the roles gallery and the palette's role pages, kept in localStorage (a
 * per-viewer convenience: a blocked or empty storage simply starts with the primary set).
 */
import { useSyncExternalStore } from "react";
import { ROLE, ROLES, type RoleDef, type RoleId } from "../../shared/roles";

const KEY = "cw.fullLibrary";
const read = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
let full = read();
const listeners = new Set<() => void>();

export function setFullLibrary(on: boolean) {
  full = on;
  try { localStorage.setItem(KEY, on ? "1" : "0"); } catch { /* storage unavailable: remember for this page only */ }
  listeners.forEach(l => l());
}
export const fullLibrary = () => full;
export function useFullLibrary(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(cb => { listeners.add(cb); return () => listeners.delete(cb); }, () => full);
  return [on, setFullLibrary];
}

/** The roles to offer: the primary set, plus any role already in the deck, plus everything when the full library is open. */
export const offered = (r: RoleDef, deck: RoleId[], all: boolean) => all || r.library === "primary" || deck.includes(r.id);
/** How many extended roles the primary view hides (those not already in the deck). */
export const hiddenCount = (deck: RoleId[], pred: (r: RoleDef) => boolean = () => true) => ROLES.filter(r => pred(r) && r.library === "extended" && !deck.includes(r.id)).length;
export const isExtended = (id: RoleId) => ROLE[id]?.library === "extended";
