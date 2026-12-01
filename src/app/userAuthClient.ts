/**
 * The browser's side of sign-in for people (Better Auth; the server's side is convex/userAuth.ts). It talks to
 * /api/auth on the backend's HTTP origin: the app's own origin once deployed, another one in local development.
 * Nothing secret is here: the Google client id and secret live in the backend's environment only.
 */
import { convexClient, crossDomainClient } from "@convex-dev/better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/**
 * The backend's HTTP origin: given at build time; or this page's own origin when the backend serves the app
 * (docs/deploy.md); or worked out from the Convex URL (`.convex.cloud` → `.convex.site`; local 3210 → 3211).
 */
const siteUrl = (): string => {
  const given = import.meta.env.VITE_CONVEX_SITE_URL as string | undefined;
  if (given) return given;
  if (location.hostname.endsWith(".convex.site")) return location.origin;
  const cloud = import.meta.env.VITE_CONVEX_URL as string;
  return /\.convex\.cloud\/?$/.test(cloud) ? cloud.replace(/\.convex\.cloud\/?$/, ".convex.site") : cloud.replace(/:3210\/?$/, ":3211");
};

export const authClient = createAuthClient({ baseURL: siteUrl(), plugins: [convexClient(), crossDomainClient()] });
