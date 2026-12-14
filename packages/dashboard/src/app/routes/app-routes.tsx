import type { RouteObject } from "react-router";

import { NotFoundPage } from "../../pages/not-found";
// import { OverviewPage } from "../../pages/overview";
import { ROUTE_PATH } from "../../shared/config";
import { AppLayout } from "./AppLayout";
import { HomePage } from "../../pages/home";

const ANY_OTHER_PATH = "*";

// As telas do painel, todas dentro da mesma moldura.
export const APP_ROUTES: RouteObject[] = [
    {
        element: <AppLayout />,
        children: [
            { path: ROUTE_PATH.OVERVIEW, element: <HomePage /> },
            { path: ANY_OTHER_PATH, element: <NotFoundPage /> },
        ],
    },
];
