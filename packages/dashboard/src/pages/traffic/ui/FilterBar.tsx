import { useMessages } from "../../../shared/i18n";
import { describeOriginOptions, describeStatusOptions, optionsOf } from "../config/filter-options";
import { TRAFFIC_PAGE_MESSAGES } from "../i18n";
import { hasActiveFilter } from "../model/exchange-filters";
import { FILTER_PARAM, type FilterChoices } from "../model/filter-params";
import type { ExchangeFilterControls } from "../model/use-exchange-filters";
import { FilterSelect } from "./FilterSelect";
import { SEARCH_CLASSES } from "./filter-styles";

const CLEAR_BUTTON_CLASSES =
    "h-9 cursor-pointer rounded-md bg-surface-raised px-4 text-body-sm font-medium text-ink hover:bg-border disabled:cursor-not-allowed disabled:opacity-50";

interface FilterBarProps {
    controls: ExchangeFilterControls;
    choices: FilterChoices;
    shown: number;
    total: number;
}

// Os filtros num cartão, como o filtro de referência: os campos à esquerda e, à direita, a contagem e o limpar. Os
// filtros valem a cada escolha, sem um botão de buscar: a lista é ao vivo. Numa linha só enquanto o cartão tem a largura
// do pior caso (a contagem "500 de 500 trocas"); mais estreito, os campos quebram em linhas, e a contagem e o limpar
// descem para a linha de baixo. A escolha é pela largura do cartão (container query), e não pelo espaço que sobra ao
// lado da contagem: assim, a linha não quebra nem volta conforme a contagem cresce.
const BAR_CLASSES = "flex flex-col gap-3 @min-[70rem]:flex-row @min-[70rem]:items-center @min-[70rem]:justify-between";
const FIELDS_CLASSES = "flex min-w-0 flex-1 flex-wrap items-center gap-3 @min-[70rem]:flex-nowrap";

export function FilterBar({ controls, choices, shown, total }: Readonly<FilterBarProps>) {
    const messages = useMessages(TRAFFIC_PAGE_MESSAGES).filters;
    const active = hasActiveFilter(controls.filters);
    return (
        <div role="search" aria-label={messages.barLabel} className="@container rounded-lg bg-surface p-4">
            <div className={BAR_CLASSES}>
                <FilterFields controls={controls} choices={choices} />
                <div className="flex shrink-0 items-center justify-end gap-3">
                    {active && <FilteredCount shown={shown} total={total} />}
                    <button type="button" onClick={controls.clearFilters} disabled={!active} className={CLEAR_BUTTON_CLASSES}>
                        {messages.clear}
                    </button>
                </div>
            </div>
        </div>
    );
}

function FilterFields({ controls, choices }: Readonly<{ controls: ExchangeFilterControls; choices: FilterChoices }>) {
    return (
        <div className={FIELDS_CLASSES}>
            <SearchField text={controls.filters.search} onSearch={controls.search} />
            <ChoiceFilters controls={controls} choices={choices} />
        </div>
    );
}

function SearchField({ text, onSearch }: Readonly<{ text: string; onSearch(text: string): void }>) {
    const { searchLabel, searchPlaceholder } = useMessages(TRAFFIC_PAGE_MESSAGES).filters;
    return (
        <input
            type="search"
            aria-label={searchLabel}
            value={text}
            onChange={(event) => onSearch(event.target.value)}
            placeholder={searchPlaceholder}
            className={SEARCH_CLASSES}
        />
    );
}

function ChoiceFilters({ controls, choices }: Readonly<{ controls: ExchangeFilterControls; choices: FilterChoices }>) {
    const messages = useMessages(TRAFFIC_PAGE_MESSAGES).filters;
    const { filters, choose } = controls;
    return (
        <>
            <FilterSelect
                text={messages.choices.status}
                options={describeStatusOptions(messages)}
                value={filters.status}
                onChoose={(value) => choose(FILTER_PARAM.STATUS, value)}
            />
            <FilterSelect
                text={messages.choices.origin}
                options={describeOriginOptions(messages)}
                value={filters.origin}
                onChoose={(value) => choose(FILTER_PARAM.ORIGIN, value)}
            />
            <FilterSelect
                text={messages.choices.method}
                options={optionsOf(choices.methods)}
                value={filters.method}
                onChoose={(value) => choose(FILTER_PARAM.METHOD, value)}
            />
            <BackendFilter controls={controls} backends={choices.backends} />
        </>
    );
}

// Nas rotas da aplicação não há backends, e o filtro não aparece.
function BackendFilter({ controls, backends }: Readonly<{ controls: ExchangeFilterControls; backends: readonly string[] }>) {
    const { choices } = useMessages(TRAFFIC_PAGE_MESSAGES).filters;
    if (backends.length === 0) return null;
    return (
        <FilterSelect
            text={choices.backend}
            options={optionsOf(backends)}
            value={controls.filters.backend}
            onChoose={(value) => controls.choose(FILTER_PARAM.BACKEND, value)}
        />
    );
}

// Só com um filtro ativo: diz se ele pegou alguma coisa e quanto escondeu, o que a lista virtualizada não mostra. Sem
// filtro, o total pararia nas trocas guardadas (RETAINED_EXCHANGES) e pareceria tudo o que o frevo atendeu. Não é
// anunciada a cada troca nova: num tráfego intenso, o leitor de tela não falaria de outra coisa. Os dígitos de largura
// igual impedem que a barra tremelique enquanto o número muda.
function FilteredCount({ shown, total }: Readonly<{ shown: number; total: number }>) {
    const { count } = useMessages(TRAFFIC_PAGE_MESSAGES).filters;
    return <p className="text-body-sm whitespace-nowrap text-ink-muted tabular-nums">{count(shown, total)}</p>;
}
