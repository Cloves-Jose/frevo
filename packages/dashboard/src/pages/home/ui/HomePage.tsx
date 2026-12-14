import { PageLayout } from "../../../shared/ui/page-layout";
import { BackendList } from "./BackendList";
import { LastError } from "./LastError";
import { MetricSummary } from "./MetricSummary";
import { RecentExchanges } from "./RecentExchanges";

export function HomePage() {
    return (
        <PageLayout
            title="Visão geral"
            subtitle="O último minuto do tráfego que passou pelo frevo, atualizado a cada segundo."
        >
            <div className="flex flex-col gap-6">
                <MetricSummary />
                <div className="grid grid-cols-2 gap-6">
                    <BackendList />
                    <LastError />
                </div>
                <RecentExchanges />
            </div>
        </PageLayout>
    );
}
