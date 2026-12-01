/**
 * Which build the backend is (shared/buildId.ts). Public and needs no sign-in: every tab asks, signed in or not, and
 * reloads itself when its own bundle is from another build (src/app/build.tsx). It returns the id and nothing else.
 */
import { query } from "./_generated/server";
import { BUILD_ID } from "../shared/buildId";

export const id = query({ args: {}, handler: () => BUILD_ID });
