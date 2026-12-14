import { PageTitle } from "../../../shared/ui/page-title";
import { MetricSummary } from "./MetricSummary";

export function HomePage() {
    return (
        <>
            <PageTitle
                title="Visão geral"
                subtitle="O último minuto do tráfego que passou pelo frevo, atualizado a cada segundo."
            />
            <MetricSummary />
        </>
    );
}
