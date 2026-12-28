import { createRoot } from "react-dom/client";
import { Root } from "./App.tsx";
import "./styles.css";

const root = document.getElementById("root");
if (root) createRoot(root).render(<Root />);
