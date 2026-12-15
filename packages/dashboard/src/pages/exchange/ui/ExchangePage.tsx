import { RETAINED_EXCHANGES, type ExchangeEvent } from "@frevo/events";
import { Link, useParams } from "react-router";

import { selectHasSnapshot, useTrafficSelector } from "../../../entities/traffic";
import { ROUTE_PATH } from "../../../shared/config";
import { EmptyNote } from "../../../shared/ui/empty-note";
import { PageLayout } from "../../../shared/ui/page-layout";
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
    const hasSnapshot = useTrafficSelector(selectHasSnapshot);
    return (
        <PageLayout
            breadcrumb={<Breadcrumb exchangeId={exchangeId} />}
            title={`Troca ${exchangeId}`}
            subtitle="O detalhe de uma requisição que passou pelo frevo."
        >
            {hasSnapshot ? <NotRetainedNote /> : <EmptyNote>Aguardando o frevo.</EmptyNote>}
        </PageLayout>
    );
}

function NotRetainedNote() {
    return (
        <EmptyNote>
            Esta troca não está mais guardada: o frevo mantém as últimas {RETAINED_EXCHANGES} e recomeça do zero quando
            reinicia.{" "}
            <Link to={ROUTE_PATH.TRAFFIC} className="text-accent-ink underline">
                Ver o tráfego ao vivo
            </Link>
        </EmptyNote>
    );
}
