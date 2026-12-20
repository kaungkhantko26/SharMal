import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { LangProvider } from "./i18n";
import { DataProvider } from "./api";
import { AuthProvider } from "./auth";
import "./styles.css";

// Static HTML addresses are aliases of app routes, including older saved links.
if (/\/(?:index|spa)\.html\/?$/.test(window.location.pathname)) {
  const url = new URL(window.location.href);
  url.pathname = url.pathname.replace(/\/(?:index|spa)\.html\/?$/, "") || "/";
  window.history.replaceState(window.history.state, "", url);
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <LangProvider>
        <AuthProvider>
          <DataProvider>
            <App />
          </DataProvider>
        </AuthProvider>
      </LangProvider>
    </BrowserRouter>
  </StrictMode>
);
