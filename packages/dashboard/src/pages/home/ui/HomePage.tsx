import { PageTitle } from "../../../shared/ui/page-title";
import { BackendList } from "./BackendList";
import { LastError } from "./LastError";
import { MetricSummary } from "./MetricSummary";

export function HomePage() {
    return (
        <>
            <PageTitle
                title="Visão geral"
                subtitle="O último minuto do tráfego que passou pelo frevo, atualizado a cada segundo."
            />
            <div className="flex flex-col gap-6">
                <MetricSummary />
                <div className="grid grid-cols-2 gap-6">
                    <BackendList />
                    <LastError />
                </div>
            </div>
        </>
    );
}
