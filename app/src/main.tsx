import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./app";
import { start } from "./lib/keeper";

createRoot(document.getElementById("root")!).render(<App />);
start();
