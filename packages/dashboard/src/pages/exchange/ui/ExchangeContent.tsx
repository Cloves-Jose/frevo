import { SIMULATED_FAULT, type ExchangeEvent, type FailedExchange } from "@frevo/events";

import { corsBlockOf } from "../../../entities/traffic";
import type { HeaderVisibility } from "../model/use-revealed-headers";
import { Attempts } from "./Attempts";
import { CorsWarning } from "./CorsWarning";
import { ReceivedLine } from "./ReceivedLine";
import { RequestHeaders } from "./RequestHeaders";
import { BackendResponse, ClientResponse } from "./Responses";
import { Summary } from "./Summary";
import { Timeline } from "./Timeline";
import { SimulatedError, WhatHappened } from "./WhatHappened";

interface ExchangeContentProps {
    exchange: ExchangeEvent;
    visibility: HeaderVisibility;
}

// Colunas iguais, quantos forem os painéis da linha; numa tela estreita, um embaixo do outro.
const ROW_CLASSES = "grid grid-cols-1 gap-6 xl:auto-cols-fr xl:grid-flow-col xl:grid-cols-none";
// Ao lado de uma explicação só, a linha do tempo é o segundo item da grade. Com duas, ou com nenhuma, ela começa uma
// linha (item ímpar) e ocupa as duas colunas. O último painel cresce até a altura do que está ao lado.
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

// Até duas explicações, a da falha (ou a do 500 simulado, que não conta como falha) e a do bloqueio de CORS, e a linha do tempo no espaço que sobra.
function Overview({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const corsBlock = corsBlockOf(exchange);
    return (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            {isFailed(exchange) && <WhatHappened exchange={exchange} />}
            {exchange.chaos?.fault === SIMULATED_FAULT.ERROR && <SimulatedError exchange={exchange} />}
            {corsBlock !== undefined && <CorsWarning block={corsBlock} />}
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
