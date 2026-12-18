import { useMessages } from "../../../shared/i18n";
import { PageLayout } from "../../../shared/ui/page-layout";
import { HOME_MESSAGES } from "../i18n";
import { BackendList } from "./BackendList";
import { LastError } from "./LastError";
import { MetricSummary } from "./MetricSummary";
import { RecentExchanges } from "./RecentExchanges";

export function HomePage() {
    const { title, subtitle } = useMessages(HOME_MESSAGES);
    return (
        <PageLayout title={title} subtitle={subtitle}>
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
