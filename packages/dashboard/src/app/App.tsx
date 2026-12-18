import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";

import { LocaleProvider } from "./i18n/LocaleProvider";
import { APP_ROUTES } from "./routes/app-routes";
import { TrafficProvider } from "./traffic/TrafficProvider";

// Cada tela tem uma URL de verdade, com o voltar do navegador. A conexão com o frevo e o idioma ficam por fora das
// rotas: trocar de tela não reabre a conexão, e trocar de idioma também não.
const router = createBrowserRouter(APP_ROUTES);

export function App() {
    return (
        <TrafficProvider>
            <LocaleProvider>
                <RouterProvider router={router} />
            </LocaleProvider>
        </TrafficProvider>
    );
}
