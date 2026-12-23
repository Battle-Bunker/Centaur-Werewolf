/**
 * The viewer's suspicion tokens as the page shows them, and the one way the page changes them. The seat's menu
 * (Tokens.tsx) and the tokens dragged over the board (tokenDrag.ts) both read `useTokenBoard().tokens` and both write
 * through it, with the registry's `notes.token` command.
 *
 * A change shows at once: it is laid over the server's answer until the command has been answered (a dropped token
 * stays where it was dropped). A refused command takes its change back.
 */
import { useMemo, useSyncExternalStore } from "react";
import { placeToken, tokenKey, TOKENS_PER_SEAT, tokenName, type Suspicions } from "../../shared/suspicions";
import type { Slot } from "../../shared/roles";
import { useApp, type View } from "./store";

interface Change { game: string; at: Slot; token: string; on: boolean }
let pending: readonly Change[] = [];
const readers = new Set<() => void>();
const setPending = (next: readonly Change[]) => { pending = next; readers.forEach(f => f()); };
const subscribe = (f: () => void) => { readers.add(f); return () => { readers.delete(f); }; };

/** Whether the viewer can place tokens now (seated, during the night, the discussion or the vote). */
export const canToken = (v: View) => !!v.game?.mine && (v.phase === "night" || v.phase === "day" || v.phase === "vote");

export interface TokenBoard {
  /** The viewer's own tokens, by place (`tokenKey`). Empty when they hold no seat in the game in view. */
  tokens: Suspicions;
  set(at: Slot, token: string, on: boolean): void;
  /** Carries a token from one place to another; `from` null is the bar, and `to` null puts it back there. */
  move(token: string, from: Slot | null, to: Slot | null): void;
}

export function useTokenBoard(): TokenBoard {
  const { view, exec, toast } = useApp();
  const changes = useSyncExternalStore(subscribe, () => pending);
  const game = view ? `${view.code}:${view.round}` : "";
  const stored = view?.game?.mine?.suspicions as Suspicions | undefined;
  const tokens = useMemo(() => changes.reduce((s, c) => (c.game === game ? placeToken(s, c.at, c.token, c.on) : s), stored ?? {}), [stored, changes, game]);
  return useMemo(() => {
    const set = (at: Slot, token: string, on: boolean) => {
      const change: Change = { game, at, token, on };
      setPending([...pending, change]);
      // A moment longer than the answer, so the new view is on the page before the overlay goes.
      const done = () => setTimeout(() => setPending(pending.filter(c => c !== change)), 60);
      void exec("notes.token", { ...(at.k === "c" ? { center: at.i } : { seat: at.i }), token, on }).then(done, done);
    };
    const move = (token: string, from: Slot | null, to: Slot | null) => {
      if (to) {
        const there = tokens[tokenKey(to)] ?? [];
        if (!there.includes(token) && there.length >= TOKENS_PER_SEAT) toast(`${TOKENS_PER_SEAT} tokens at most in one place: ${tokenName(there[0])} went back to the bar.`);
        set(to, token, true);
      }
      if (from) set(from, token, false);
    };
    return { tokens, set, move };
  }, [tokens, game, exec, toast]);
}
