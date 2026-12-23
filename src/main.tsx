import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { ThemeProvider } from "@/components/ThemeProvider";
import { TrayFlyoutApp } from "@/components/tray/TrayFlyoutApp";
import "./index.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Root element #root not found");
}

const isTrayView =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("view") === "tray";

createRoot(root).render(
  <StrictMode>
    <ThemeProvider>
      {isTrayView ? <TrayFlyoutApp /> : <App />}
    </ThemeProvider>
  </StrictMode>,
);
