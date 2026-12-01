/**
 * What is left of Better Auth, which signed people in before Convex Auth did (docs/auth.md, "Moving from Better
 * Auth"). This is NOT the Better Auth component or any of its code: it is a small read-only stand-in mounted under
 * the old component's name, `betterAuth`, so that the old component's data stays attached to the deployment and one
 * thing in it stays readable: which Google account was which old user id (lookup.ts). It serves no routes, signs
 * nobody in and writes nothing. Delete this folder and its `app.use` once everyone who matters has signed in again;
 * the data is then detached from the code and can be deleted from the dashboard.
 */
import { defineComponent } from "convex/server";

export default defineComponent("betterAuth");
