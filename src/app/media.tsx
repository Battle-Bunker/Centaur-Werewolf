/**
 * The table's video call, bound to the room in view: one `MediaSession` per room, fed the phase's policy (from the
 * room view) and the app's connection state (from the heartbeat), and left when the person leaves the room's page.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import { MEDIA_CLOSED } from "../../shared/media";
import { mediaBus, MediaSession, type MediaState, type Ticket } from "./mediaSession";
import { isUnanswered, useApp } from "./store";

const Ctx = createContext<{ session: MediaSession; state: MediaState } | null>(null);
export const useMedia = () => useContext(Ctx)!;

export function MediaProvider({ children }: { children: ReactNode }) {
  const { code, view, link, toast, request } = useApp();
  const deps = useRef({ toast, request });
  deps.current = { toast, request };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const session = useMemo(() => new MediaSession({
    ticket: background => deps.current.request("media.join", {}, { prompt: background }) as Promise<Ticket>,
    unanswered: isUnanswered,
    toast: (text, tone) => deps.current.toast(text, tone),
  }), [code]);
  useEffect(() => { mediaBus.current = session; return () => { if (mediaBus.current === session) mediaBus.current = null; void session.leave(); }; }, [session]);

  const member = !!view?.me, configured = !!view?.media.configured;
  const policy = member && configured ? view!.media.policy : MEDIA_CLOSED;
  useEffect(() => { session.setPolicy(policy); }, [session, policy.audio, policy.video, policy.subscribe]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { session.setLink(link === "ok"); }, [session, link]);
  // No longer at this table (removed, or the room is gone): out of its call too.
  useEffect(() => { if (view !== undefined && !member) void session.leave(); }, [session, view, member]);

  const state = useSyncExternalStore(session.subscribe, session.snapshot);
  const value = useMemo(() => ({ session, state }), [session, state]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
