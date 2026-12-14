import { useTrafficState, type TrafficData } from "../../../entities/traffic";
import { EmptyNote } from "../../../shared/ui/empty-note";
import { PageTitle } from "../../../shared/ui/page-title";
import { NO_EXCHANGES } from "../model/live-list";
import { useLiveList, type LiveList } from "../model/use-live-list";
import { LiveExchanges } from "./LiveExchanges";
import { TrafficActions } from "./TrafficActions";
import { TrafficNotices } from "./TrafficNotices";

// O frevo ouve na 8080, fixa até o frevo.config.ts: o exemplo funciona como está.
const FIRST_REQUEST_EXAMPLE = "curl http://localhost:8080/";

// Cada troca que passa pelo frevo, ao vivo: a lista ocupa a altura que sobra e rola por dentro, para seguir o fim.
export function TrafficPage() {
    const { connection, traffic } = useTrafficState();
    const list = useLiveList(traffic?.exchanges ?? NO_EXCHANGES);
    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
            <PageTitle
                title="Tráfego ao vivo"
                subtitle="Cada requisição que passa pelo frevo, na ordem em que chegou, com as novas embaixo."
                actions={<TrafficActions list={list} />}
            />
            <TrafficNotices connection={connection} paused={list.paused} arrivedSincePause={list.arrivedSincePause} />
            <TrafficContent traffic={traffic} list={list} />
        </div>
    );
}

function TrafficContent({ traffic, list }: Readonly<{ traffic: TrafficData | undefined; list: LiveList }>) {
    if (traffic === undefined) return <EmptyNote>Aguardando o frevo.</EmptyNote>;
    if (traffic.exchanges.length === 0) return <NoTrafficNote />;
    if (list.exchanges.length === 0) return <EmptyNote>Lista limpa. As trocas novas aparecem aqui.</EmptyNote>;
    return <LiveExchanges exchanges={list.exchanges} />;
}

function NoTrafficNote() {
    return (
        <EmptyNote>
            Nenhuma troca ainda. Faça uma requisição ao frevo para vê-la aqui:{" "}
            <code className="rounded-sm bg-surface-raised px-1.5 py-0.5 text-code text-ink">{FIRST_REQUEST_EXAMPLE}</code>
        </EmptyNote>
    );
}
