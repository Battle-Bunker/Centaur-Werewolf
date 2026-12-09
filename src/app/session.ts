/**
 * What this browser keeps for itself: a few layout numbers, and where the address bar points.
 * Identity is not kept here: a person signs in with Google (src/app/account.tsx).
 *
 * `cw.token` is the development bypass's identity only (convex/identity.ts): a random id the server accepts on a local
 * backend that allows it, and ignores everywhere else. It is made by "sign in as a development user" (or put there by a
 * test script), never by itself.
 */
const read = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const write = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode: it lasts for the tab */ } };

export const TOKEN: string | undefined = read("cw.token") || undefined;
export const devIdentity = {
  make: () => write("cw.token", crypto.randomUUID() + crypto.randomUUID()),
  clear: () => { try { localStorage.removeItem("cw.token"); } catch { /* nothing to clear */ } },
};

/**
 * Presets saved before sign-in were kept under the token this browser then held. Once signed in, the app sends that
 * token once so they become the person's (convex/presets.ts `claimLegacy`), and then forgets it. A development user's
 * token is their identity, so it is kept and only marked as done.
 */
export const legacyPresets = {
  token: (): string | null => (TOKEN && read("cw.presetsClaimed") !== TOKEN ? TOKEN : null),
  done: (forget: boolean) => { if (forget) devIdentity.clear(); else if (TOKEN) write("cw.presetsClaimed", TOKEN); },
};

export const readNumber = (k: string, fallback: number) => { const n = Number(read(k)); return Number.isFinite(n) && n > 0 ? n : fallback; };
export const saveNumber = (k: string, n: number) => write(k, String(Math.round(n)));

/**
 * Where the address bar points: a room (`#/ABCD`), an assistant's request to connect to the account
 * (`#/connect/<key>`), an assistant's request for a grant to one room (`#/grant/<key>`), or the front page.
 */
export type Route = { kind: "home" } | { kind: "room"; code: string } | { kind: "connect"; request: string } | { kind: "grant"; request: string };
export function routeFromHash(): Route {
  const room = /^#\/([A-Za-z]{4})$/.exec(location.hash);
  if (room) return { kind: "room", code: room[1].toUpperCase() };
  const connect = /^#\/connect\/([A-Za-z0-9_\-.~]+)$/.exec(location.hash);
  if (connect) return { kind: "connect", request: connect[1] };
  const grant = /^#\/grant\/([A-Za-z0-9_\-.~]+)$/.exec(location.hash);
  if (grant) return { kind: "grant", request: grant[1] };
  return { kind: "home" };
}

/** 32 random bytes, base64url: the secret only this browser holds while it answers an assistant's request. */
export function randomSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** A request this browser was answering when it went off to create or join a table first. */
export const pendingConnect = { get: () => read("cw.connect") || null, set: (k: string | null) => write("cw.connect", k ?? "") };
