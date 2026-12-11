import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";

import { APP_ROUTES } from "./routes/app-routes";
import { TrafficProvider } from "./traffic/TrafficProvider";

// Cada tela tem uma URL de verdade, com o voltar do navegador. A conexão com o frevo fica por fora das rotas: trocar
// de tela não a reabre.
const router = createBrowserRouter(APP_ROUTES);

export function App() {
    return (
        <TrafficProvider>
            <RouterProvider router={router} />
        </TrafficProvider>
    );
}
