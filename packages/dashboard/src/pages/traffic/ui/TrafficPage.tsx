import type { DashboardConfiguration, ExchangeEvent } from "@frevo/events";

import {
    selectConfiguration,
    selectConnectionStatus,
    selectExchanges,
    useTrafficSelector,
    WaitingNote,
} from "../../../entities/traffic";
import { useMessages } from "../../../shared/i18n";
import { EmptyNote } from "../../../shared/ui/empty-note";
import { PageTitle } from "../../../shared/ui/page-title";
import { TRAFFIC_PAGE_MESSAGES } from "../i18n";
import { filterExchanges } from "../model/exchange-filters";
import type { FilterChoices } from "../model/filter-params";
import { NO_EXCHANGES, newestFirst } from "../model/live-list";
import { useExchangeFilters, type ExchangeFilterControls } from "../model/use-exchange-filters";
import { useLiveList, type LiveList } from "../model/use-live-list";
import { FilterBar } from "./FilterBar";
import { LiveExchanges } from "./LiveExchanges";
import { TrafficActions } from "./TrafficActions";
import { TrafficNotices } from "./TrafficNotices";

// O frevo ouve na 8080, fixa até o frevo.config.ts: o exemplo funciona como está.
const FIRST_REQUEST_EXAMPLE = "curl http://localhost:8080/";
const NO_CHOICES: FilterChoices = { methods: [], backends: [] };

// Cada troca que passa pelo frevo, ao vivo, com as novas em cima: a lista ocupa a altura que sobra e rola por dentro.
// Os filtros valem sobre o que pausar e limpar deixaram na tela.
export function TrafficPage() {
    const messages = useMessages(TRAFFIC_PAGE_MESSAGES);
    const connection = useTrafficSelector(selectConnectionStatus);
    const exchanges = useTrafficSelector(selectExchanges);
    const configuration = useTrafficSelector(selectConfiguration);
    const list = useLiveList(exchanges ?? NO_EXCHANGES);
    const choices = configuration === undefined ? NO_CHOICES : filterChoicesOf(configuration);
    const controls = useExchangeFilters(choices);
    const shown = filterExchanges(list.exchanges, controls.filters);
    return (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
            <PageTitle title={messages.title} subtitle={messages.subtitle} actions={<TrafficActions list={list} />} />
            <TrafficNotices connection={connection} paused={list.paused} arrivedSincePause={list.arrivedSincePause} />
            {exchanges === undefined ? null : (
                <FilterBar controls={controls} choices={choices} shown={shown.length} total={list.exchanges.length} />
            )}
            <TrafficContent exchanges={exchanges} list={list} shown={shown} controls={controls} />
        </div>
    );
}

// Os métodos e os backends que o frevo disse no snapshot: as opções não mudam enquanto as trocas passam.
function filterChoicesOf(configuration: DashboardConfiguration): FilterChoices {
    return { methods: configuration.methods, backends: configuration.proxy?.backends ?? NO_CHOICES.backends };
}

interface TrafficContentProps {
    // Todas as trocas guardadas, ausentes antes do primeiro snapshot.
    exchanges: readonly ExchangeEvent[] | undefined;
    list: LiveList;
    shown: readonly ExchangeEvent[];
    controls: ExchangeFilterControls;
}

function TrafficContent({ exchanges, list, shown, controls }: Readonly<TrafficContentProps>) {
    const { cleared } = useMessages(TRAFFIC_PAGE_MESSAGES);
    if (exchanges === undefined) return <WaitingNote />;
    if (exchanges.length === 0) return <NoTrafficNote />;
    if (list.exchanges.length === 0) return <EmptyNote>{cleared}</EmptyNote>;
    if (shown.length === 0) return <NoMatchNote onClearFilters={controls.clearFilters} />;
    return <LiveExchanges exchanges={newestFirst(shown)} />;
}

function NoTrafficNote() {
    const { noTraffic } = useMessages(TRAFFIC_PAGE_MESSAGES);
    return (
        <EmptyNote>
            {noTraffic}{" "}
            <code className="rounded-sm bg-surface-raised px-1.5 py-0.5 text-code text-ink">{FIRST_REQUEST_EXAMPLE}</code>
        </EmptyNote>
    );
}

function NoMatchNote({ onClearFilters }: Readonly<{ onClearFilters(): void }>) {
    const { noMatch, filters } = useMessages(TRAFFIC_PAGE_MESSAGES);
    return (
        <EmptyNote>
            {noMatch}{" "}
            <button type="button" onClick={onClearFilters} className="cursor-pointer text-accent-ink underline">
                {filters.clear}
            </button>
        </EmptyNote>
    );
}
