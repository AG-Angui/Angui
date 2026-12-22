import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import "./index.css";
import App from "./App.tsx";
import { AuthProvider } from "./auth/AuthContext.tsx";
import { applySystemColorScheme } from "./colorScheme";
import { registerPreventionCache } from "./offline/prevention-cache.ts";

window.addEventListener("load", registerPreventionCache);
const stopWatchingColorScheme = applySystemColorScheme();
import.meta.hot?.dispose(stopWatchingColorScheme);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
