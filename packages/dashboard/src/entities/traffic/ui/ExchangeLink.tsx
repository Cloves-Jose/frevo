import type { ExchangeEvent } from "@frevo/events";
import { Link, useLocation } from "react-router";

import { exchangePathOf } from "../../../shared/config";

// O que a tela de detalhe recebe de quem a abriu: os filtros da lista, para o caminho de volta os manter.
export interface ExchangeLinkState {
    listSearch: string;
}

interface ExchangeLinkProps {
    exchange: ExchangeEvent;
    label: string;
}

// O caminho de uma troca até o detalhe dela.
export function ExchangeLink({ exchange, label }: Readonly<ExchangeLinkProps>) {
    const { search } = useLocation();
    const state: ExchangeLinkState = { listSearch: search };
    return (
        <Link to={exchangePathOf(exchange.id)} state={state} className="hover:underline">
            {label}
        </Link>
    );
}
