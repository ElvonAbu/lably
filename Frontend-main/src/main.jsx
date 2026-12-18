import "./comms/pcTap.js"; // must be first: records WebRTC connections for the call-quality stats
import { lockHistory } from "./utils/lockHistory";
import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import ErrorBoundary from "./comms/ErrorBoundary.jsx";
import "./api/testConnection";

import "./index.css";
import "mapbox-gl/dist/mapbox-gl.css";

lockHistory(); // no back gesture inside the app
ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
// Alerts when the app is closed need a service worker (it caches nothing, see public/sw.js).
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
}

// After a rebuild an already-open page may ask for a script file that no longer exists (the server answers with
// the HTML page, hence "'text/html' is not a valid JavaScript MIME type"). Reload once to pick up the new build.
window.addEventListener("vite:preloadError", () => {
  if (sessionStorage.getItem("lably_reloaded_once") === "1") return;
  sessionStorage.setItem("lably_reloaded_once", "1");
  window.location.reload();
});
window.addEventListener("load", () => setTimeout(() => sessionStorage.removeItem("lably_reloaded_once"), 8000));
