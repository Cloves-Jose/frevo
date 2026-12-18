import { ChevronLeft } from "lucide-react";
import { Link, useLocation } from "react-router";

import type { ExchangeLinkState } from "../../../entities/traffic";
import { ROUTE_PATH } from "../../../shared/config";
import { useMessages } from "../../../shared/i18n";
import { EXCHANGE_MESSAGES } from "../i18n";

// O caminho de volta, com os filtros que a lista tinha quando a troca foi aberta.
export function Breadcrumb({ exchangeId }: Readonly<{ exchangeId: string }>) {
    const messages = useMessages(EXCHANGE_MESSAGES).page;
    const location = useLocation();
    return (
        <nav aria-label={messages.breadcrumb} className="flex items-center gap-2 pb-2 text-body-sm text-ink-muted">
            <Link
                to={{ pathname: ROUTE_PATH.TRAFFIC, search: listSearchOf(location.state) }}
                className="flex items-center gap-1 text-accent-ink underline"
            >
                <ChevronLeft aria-hidden="true" className="size-4" />
                {messages.liveTraffic}
            </Link>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{messages.exchange(exchangeId)}</span>
        </nav>
    );
}

// Quem chega por um link direto não traz os filtros.
function listSearchOf(state: unknown): string {
    return isExchangeLinkState(state) ? state.listSearch : "";
}

function isExchangeLinkState(state: unknown): state is ExchangeLinkState {
    return typeof state === "object" && state !== null && "listSearch" in state && typeof state.listSearch === "string";
}
