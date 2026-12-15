import type { RouteObject } from "react-router";

import { ExchangePage } from "../../pages/exchange";
import { HomePage } from "../../pages/home";
import { NotFoundPage } from "../../pages/not-found";
import { TrafficPage } from "../../pages/traffic";
import { ROUTE_PATH } from "../../shared/config";
import { AppLayout } from "./AppLayout";

const ANY_OTHER_PATH = "*";

// As telas do painel, todas dentro da mesma moldura.
export const APP_ROUTES: RouteObject[] = [
    {
        element: <AppLayout />,
        children: [
            { path: ROUTE_PATH.OVERVIEW, element: <HomePage /> },
            { path: ROUTE_PATH.TRAFFIC, element: <TrafficPage /> },
            { path: ROUTE_PATH.EXCHANGE, element: <ExchangePage /> },
            { path: ANY_OTHER_PATH, element: <NotFoundPage /> },
        ],
    },
];
