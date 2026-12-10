/**
 * Keeping the tab on the current build, and never leaving a blank page.
 *
 * A tab that loaded before a deploy runs the old bundle against the new backend, and the two may no longer agree on
 * the shape of what the server sends. `BuildWatch` subscribes to the server's build id (convex/build.ts) and, when it
 * differs from this bundle's (shared/buildId.ts), reloads the page; shared/staleClient.ts decides when, and when to
 * stop reloading and ask instead. `ErrorBoundary` catches a crash while rendering and offers a reload.
 *
 * During a deploy the new backend is live for a minute or so before the new web app is published, and a reload in
 * that time would fetch the old bundle again. So before reloading, the tab looks at the page the server is serving
 * now: while it still names the script this tab is running, it waits and looks again.
 *
 * A round in progress (night, day, vote) is never reloaded by itself: the tab offers a quiet bar the person can
 * dismiss, and reloads once the round reaches the result screen or the lobby. The app reports where it is
 * (`reportPhase`, from src/app/store.tsx) and when the old bundle has actually broken (`reportBroken`: a crash caught
 * by the error boundary, the room view failing, a command failing with an error that is not the game's own); broken,
 * it reloads even mid-round, within the same loop guard.
 */
import { useQuery } from "convex/react";
import { Component, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { api } from "../../convex/_generated/api";
import { BUILD_ID } from "../../shared/buildId";
import { isStale, NO_RELOADS, RELOAD_GAP_MS, staleDecision, type ReloadMemory, type Situation } from "../../shared/staleClient";

/** The last build id the server gave: kept outside React so the crash screen can read it whatever has unmounted. */
let serverBuild: string | undefined;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
/** Whether this tab is known to be running an older build than the server. */
const useStale = () => useSyncExternalStore(subscribe, () => isStale(BUILD_ID, serverBuild));

/** Where the tab is, as the app last reported it. "unknown" until the app has said: never reload blind. */
let where: Situation = { phase: "unknown", broken: false };
const setWhere = (next: Situation) => {
  if (next.phase === where.phase && next.broken === where.broken) return;
  where = next;
  listeners.forEach(fn => fn());
};
/** The phase of the room in view: "home" outside a room, "unknown" while the room is loading. */
export const reportPhase = (phase: Situation["phase"]) => setWhere({ ...where, phase });
/** The old bundle has actually broken (a crash, a failing query or command): it may reload even mid-round. */
export const reportBroken = () => setWhere({ ...where, broken: true });
const useWhere = () => useSyncExternalStore(subscribe, () => where);

const KEY = "cw.reloads";
/** null: sessionStorage cannot be used, so reloads cannot be counted. */
function readMemory(): ReloadMemory | null {
  try {
    const m = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<ReloadMemory> | null;
    return m && typeof m.count === "number" && typeof m.last === "number" ? { count: m.count, last: m.last } : NO_RELOADS;
  } catch { return null; }
}
/** False if it could not be written (or does not read back): the caller must not reload on the strength of it. */
function writeMemory(m: ReloadMemory): boolean {
  try { sessionStorage.setItem(KEY, JSON.stringify(m)); return readMemory()?.count === m.count; } catch { return false; }
}
const clearMemory = () => { try { sessionStorage.removeItem(KEY); } catch { /* nothing to clear */ } };

/** A text field with something typed in it has the focus: a reload would lose it. Waited for, but not for ever. */
const TYPING_GRACE_MS = 30_000;
function typing(): boolean {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement) return el.value !== "";
  if (el instanceof HTMLInputElement) return el.value !== "" && !["checkbox", "radio", "button", "submit", "range", "file", "color"].includes(el.type);
  return el instanceof HTMLElement && el.isContentEditable;
}

/** True when the page the server serves right now still loads the script this tab is running. Unsure counts as no. */
async function sameBundleStillServed(): Promise<boolean> {
  try {
    const mine = document.querySelector('script[type="module"][src]')?.getAttribute("src");
    if (!mine) return false;
    const res = await fetch(location.pathname, { cache: "no-store" });
    return res.ok && (await res.text()).includes(mine);
  } catch { return false; }
}

const reload = () => location.reload();

/** Mounted once, inside the Convex provider and outside the app's own error boundary, so a crash does not stop it. */
export function BuildWatch() {
  const server = useQuery(api.build.id);
  const { phase, broken } = useWhere();
  const [ask, setAsk] = useState(false);
  const [offer, setOffer] = useState(false);
  /** The server build whose offer the person dismissed: not offered again until another deploy. */
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    if (server === undefined) return; // not answered yet, or reconnecting: keep what was known
    serverBuild = server;
    listeners.forEach(fn => fn());
    let timer: ReturnType<typeof setTimeout> | undefined, cancelled = false, looks = 0;
    const started = Date.now();
    const again = (ms: number) => { if (!cancelled) timer = setTimeout(() => void look(), ms); };
    const look = async () => {
      const memory = readMemory();
      const d = staleDecision(BUILD_ID, server, memory, Date.now(), { phase, broken });
      setOffer(d.action === "offer");
      if (d.action === "none") { clearMemory(); setAsk(false); return; }
      if (d.action === "offer") return; // mid-round: looked at again when the phase changes
      if (d.action === "ask") { setAsk(true); return; }
      if (d.action === "wait") return again(d.ms);
      if (typing() && Date.now() - started < TYPING_GRACE_MS) return again(2_000);
      // The new web app is not published yet: reloading would bring this bundle back. Look again, less often in time.
      if (await sameBundleStillServed()) return again(++looks < 10 ? RELOAD_GAP_MS : 30_000);
      if (cancelled) return;
      if (!memory || !writeMemory({ count: memory.count + 1, last: Date.now() })) { setAsk(true); return; }
      reload();
    };
    void look();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [server, phase, broken]);

  if (ask) return (
    <div className="update-bar" role="alert">
      <span>The game was updated. Reload to continue.</span>
      <button className="btn btn-primary" onClick={reload}>Reload</button>
    </div>
  );
  if (offer && server !== undefined && dismissed !== server) return (
    <div className="update-bar update-offer" role="status">
      <span>A new version is ready — reload when convenient, or it loads by itself after this round.</span>
      <button className="btn" onClick={reload}>Reload now</button>
      <button className="btn" aria-label="Dismiss" title="Dismiss" onClick={() => setDismissed(server)}>Later</button>
    </div>
  );
  return null;
}

function Crashed() {
  const stale = useStale();
  return (
    <div className="center-note crashed" role="alert">
      <div className="center-note-card">
        <div className="eyebrow">{stale ? "Updated" : "Error"}</div>
        <h2>Something went wrong on this page.</h2>
        <p className="quiet">{stale ? "The game was updated. Reload to continue." : "Reload to carry on where you were."}</p>
        <button className="btn btn-primary" onClick={reload}>Reload</button>
      </div>
    </div>
  );
}

/** A crash while rendering shows a short message with a Reload button instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false };
  static getDerivedStateFromError() { return { crashed: true }; }
  /** A crash on an old build is the mismatch showing: it lets the watch reload even mid-round. */
  componentDidCatch() { reportBroken(); }
  render() { return this.state.crashed ? <Crashed /> : this.props.children; }
}
