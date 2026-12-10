import ReactDOM from "react-dom/client";
import "@xterm/xterm/css/xterm.css";
import "./styles.css";
import App from "./App";
import { platformClass } from "./lib/platform";

document.documentElement.classList.add(platformClass);

// A file or URL dropped anywhere the app doesn't handle drops would otherwise make
// the webview open it in place of the app. Handlers on elements still see the drop.
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

// No StrictMode: its double mount in development would start every shell twice.
ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(<App />);
