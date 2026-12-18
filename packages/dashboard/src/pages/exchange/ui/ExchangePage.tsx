import { RETAINED_EXCHANGES, type ExchangeEvent } from "@frevo/events";
import { Link, useParams } from "react-router";

import { selectHasSnapshot, useTrafficSelector, WaitingNote } from "../../../entities/traffic";
import { ROUTE_PATH } from "../../../shared/config";
import { useMessages } from "../../../shared/i18n";
import { EmptyNote } from "../../../shared/ui/empty-note";
import { PageLayout } from "../../../shared/ui/page-layout";
import { EXCHANGE_MESSAGES } from "../i18n";
import { useExchange } from "../model/use-exchange";
import { useRevealedHeaders } from "../model/use-revealed-headers";
import { Breadcrumb } from "./Breadcrumb";
import { CopyAsCurl } from "./CopyAsCurl";
import { ExchangeContent } from "./ExchangeContent";
import { ExchangeSubtitle, ExchangeTitle } from "./ExchangeHeading";

// Uma troca por inteiro: o que aconteceu, quanto cada passo levou e o que mudou em cada salto. A chave recomeça a tela
// em outra troca: o que foi revelado numa não vale para a outra.
export function ExchangePage() {
    const { exchangeId = "" } = useParams();
    return <ExchangeScreen key={exchangeId} exchangeId={exchangeId} />;
}

function ExchangeScreen({ exchangeId }: Readonly<{ exchangeId: string }>) {
    const exchange = useExchange(exchangeId);
    return exchange === undefined ? <MissingExchange exchangeId={exchangeId} /> : <ExchangeDetails exchange={exchange} />;
}

function ExchangeDetails({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const visibility = useRevealedHeaders();
    return (
        <PageLayout
            breadcrumb={<Breadcrumb exchangeId={exchange.id} />}
            title={<ExchangeTitle exchange={exchange} />}
            subtitle={<ExchangeSubtitle exchange={exchange} />}
            actions={exchange.request && <CopyAsCurl request={exchange.request} visibility={visibility} />}
        >
            <ExchangeContent exchange={exchange} visibility={visibility} />
        </PageLayout>
    );
}

function MissingExchange({ exchangeId }: Readonly<{ exchangeId: string }>) {
    const { exchange, subtitle } = useMessages(EXCHANGE_MESSAGES).page;
    const hasSnapshot = useTrafficSelector(selectHasSnapshot);
    return (
        <PageLayout breadcrumb={<Breadcrumb exchangeId={exchangeId} />} title={exchange(exchangeId)} subtitle={subtitle}>
            {hasSnapshot ? <NotRetainedNote /> : <WaitingNote />}
        </PageLayout>
    );
}

function NotRetainedNote() {
    const { notRetained, seeLiveTraffic } = useMessages(EXCHANGE_MESSAGES).page;
    return (
        <EmptyNote>
            {notRetained(RETAINED_EXCHANGES)}{" "}
            <Link to={ROUTE_PATH.TRAFFIC} className="text-accent-ink underline">
                {seeLiveTraffic}
            </Link>
        </EmptyNote>
    );
}
