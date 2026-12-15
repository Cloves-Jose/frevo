import type { ExchangeEvent, FailedExchange } from "@frevo/events";

import type { HeaderVisibility } from "../model/use-revealed-headers";
import { Attempts } from "./Attempts";
import { ReceivedLine } from "./ReceivedLine";
import { RequestHeaders } from "./RequestHeaders";
import { BackendResponse, ClientResponse } from "./Responses";
import { Summary } from "./Summary";
import { Timeline } from "./Timeline";
import { WhatHappened } from "./WhatHappened";

interface ExchangeContentProps {
    exchange: ExchangeEvent;
    visibility: HeaderVisibility;
}

// Colunas iguais, quantos forem os painéis da linha; numa tela estreita, um embaixo do outro.
const ROW_CLASSES = "grid grid-cols-1 gap-6 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none";
// Ao lado da explicação, a linha do tempo é o segundo item da grade. Sem ela, começa uma linha (item ímpar) e ocupa as
// duas colunas. O último painel cresce até a altura do que está ao lado.
const TIMELINE_COLUMN_CLASSES = "flex min-w-0 flex-col gap-6 *:last:grow xl:odd:col-span-2";

export function ExchangeContent({ exchange, visibility }: Readonly<ExchangeContentProps>) {
    return (
        <div className="flex flex-col gap-6">
            <Overview exchange={exchange} />
            {exchange.request && <RequestHeaders request={exchange.request} visibility={visibility} />}
            {exchange.received && <ReceivedLine received={exchange.received} />}
            <div className={ROW_CLASSES}>
                {wentToBackend(exchange) && <BackendResponse exchange={exchange} visibility={visibility} />}
                <ClientResponse exchange={exchange} visibility={visibility} />
                <Summary exchange={exchange} />
            </div>
        </div>
    );
}

// A explicação da falha, quando há uma, e a linha do tempo no espaço que sobra.
function Overview({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    return (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {isFailed(exchange) && <WhatHappened exchange={exchange} />}
            <div className={TIMELINE_COLUMN_CLASSES}>
                <Timeline exchange={exchange} />
                {exchange.attempts.length > 1 && <Attempts attempts={exchange.attempts} />}
            </div>
        </div>
    );
}

function isFailed(exchange: ExchangeEvent): exchange is FailedExchange {
    return exchange.error !== undefined;
}

// Nas rotas da aplicação, num 429 e numa recusa, não há resposta do backend a comparar.
function wentToBackend({ attempts }: ExchangeEvent): boolean {
    return attempts.length > 0;
}
