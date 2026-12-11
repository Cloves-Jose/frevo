import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles/index.css";

const ROOT_ELEMENT_ID = "root";

const rootElement = document.getElementById(ROOT_ELEMENT_ID);
if (rootElement === null) {
    throw new Error(`O index.html não tem o elemento #${ROOT_ELEMENT_ID}, onde o painel é montado`);
}

createRoot(rootElement).render(
    <StrictMode>
        <App />
    </StrictMode>,
);
