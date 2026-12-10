import { ConvexReactClient } from "convex/react";
import { lazy, StrictMode, Suspense, useCallback, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/fraunces/opsz.css";
import "@fontsource-variable/fraunces/opsz-italic.css";
import "@fontsource/alegreya-sans/400.css";
import "@fontsource/alegreya-sans/500.css";
import "@fontsource/alegreya-sans/700.css";
import "@fontsource/alegreya-sans/400-italic.css";
import "@fontsource-variable/jetbrains-mono";
import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { api } from "../convex/_generated/api";
import { AccountProvider } from "./app/account";
import { BuildWatch, ErrorBoundary } from "./app/build";
import { MediaProvider } from "./app/media";
import { AppProvider } from "./app/store";
import { Shell } from "./components/Shell";
import "./styles/base.css";
import "./styles/shell.css";
import "./styles/table.css";
import "./styles/result.css";
import "./styles/panel.css";
import "./styles/chat.css";
import "./styles/dialogs.css";
import "./styles/game.css";
import "./styles/cards.css";
import "./styles/roster.css";
import "./styles/lobby.css";

// No console output and no "unsaved changes" prompt from the client: a lost connection and a seat the server has gone
// quiet for must look the same in every way (docs/architecture.md, "Presence and the gate").
const makeClient = () => new ConvexReactClient(import.meta.env.VITE_CONVEX_URL as string, { logger: false, unsavedChangesWarning: false });

/**
 * The connection, replaceable: when something the app has reported as "not sent" might still be waiting in the
 * client's queue (a lost network keeps it there and would deliver it on reconnecting), the client is replaced, so
 * nothing typed while unreachable is ever delivered later.
 *
 * `BuildWatch` reloads a tab that is running an older build than the server, and the error boundaries turn a crash
 * while rendering into a message with a Reload button (src/app/build.tsx). The watch sits outside the inner boundary
 * so it keeps working when the app below it has crashed.
 */
// The session functions Convex Auth's provider calls (convex/userAuth.ts).
const AUTH_API = { refreshSession: api.userAuth.refreshSession, signOut: api.userAuth.signOut, isAuthenticated: api.userAuth.isAuthenticated };

function Root() {
  const [convex, setConvex] = useState(makeClient);
  const reset = useCallback(() => setConvex(old => { void old.close(); return makeClient(); }), []);
  return (
    <ErrorBoundary>
      <ConvexAuthProvider client={convex} api={AUTH_API}>
        <BuildWatch />
        <ErrorBoundary>
          <AccountProvider><AppProvider resetConnection={reset}><MediaProvider><Shell /></MediaProvider></AppProvider></AccountProvider>
        </ErrorBoundary>
      </ConvexAuthProvider>
    </ErrorBoundary>
  );
}

// Development only: a contact sheet of every role card (src/cards/CardSheet.tsx), left out of the production build.
const CardSheet = import.meta.env.DEV && location.hash.startsWith("#card-sheet") ? lazy(() => import("./cards/CardSheet").then(m => ({ default: m.CardSheet }))) : null;
if (CardSheet && location.hash.includes("night")) document.documentElement.dataset.theme = "night";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {CardSheet ? <Suspense><CardSheet /></Suspense> : <Root />}
  </StrictMode>,
);
