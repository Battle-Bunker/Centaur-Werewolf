/**
 * Which build this is. "dev" in the repository; the deploy workflow (.github/workflows/deploy-develop.yml) overwrites
 * this file with the commit's SHA before it deploys the backend and builds the web app, so both carry the same id.
 * A browser tab whose id differs from the server's is running an old bundle (shared/staleClient.ts).
 */
export const BUILD_ID: string = "dev";
