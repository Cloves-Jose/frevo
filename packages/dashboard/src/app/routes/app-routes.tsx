import type { RouteObject } from "react-router";

import { HomePage } from "../../pages/home";
import { NotFoundPage } from "../../pages/not-found";
import { ROUTE_PATH } from "../../shared/config";
import { AppLayout } from "./AppLayout";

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
