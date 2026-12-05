import { createRoot } from "react-dom/client";
import { App } from "./ui/App";
import "./index.css";

// Never let the browser start native text selection / image drag inside the app (breaks our pointer drags, esp. in Firefox)
const inField = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest("input,textarea");
document.addEventListener("selectstart", (e) => { if (!inField(e.target)) e.preventDefault(); });
document.addEventListener("dragstart", (e) => { if (!inField(e.target)) e.preventDefault(); });

createRoot(document.getElementById("root")!).render(<App />);
