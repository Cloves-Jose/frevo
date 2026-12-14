import { pluralize } from "../../../shared/lib";
import { optionsOf, ORIGIN_OPTIONS, STATUS_OPTIONS } from "../config/filter-options";
import { hasActiveFilter } from "../model/exchange-filters";
import { FILTER_PARAM, type FilterChoices } from "../model/filter-params";
import type { ExchangeFilterControls } from "../model/use-exchange-filters";
import { FilterSelect } from "./FilterSelect";
import { SEARCH_CLASSES } from "./filter-styles";

const EXCHANGE_FORMS = { one: "troca", other: "trocas" };
const CLEAR_BUTTON_CLASSES =
    "h-9 cursor-pointer rounded-md bg-surface-raised px-4 text-body-sm font-medium text-ink hover:bg-border disabled:cursor-not-allowed disabled:opacity-50";

interface FilterBarProps {
    controls: ExchangeFilterControls;
    choices: FilterChoices;
    shown: number;
    total: number;
}

// Os filtros num cartão, como o filtro de referência: os campos à esquerda e, à direita, a contagem e o limpar. Os
// filtros valem a cada escolha, sem um botão de buscar: a lista é ao vivo.
export function FilterBar({ controls, choices, shown, total }: Readonly<FilterBarProps>) {
    return (
        <div role="search" aria-label="Filtros do tráfego" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-surface p-4">
            <div className="flex flex-wrap items-center gap-3">
                <SearchField text={controls.filters.search} onSearch={controls.search} />
                <ChoiceFilters controls={controls} choices={choices} />
            </div>
            <div className="flex items-center gap-3">
                <ExchangeCount active={hasActiveFilter(controls.filters)} shown={shown} total={total} />
                <button type="button" onClick={controls.clearFilters} disabled={!hasActiveFilter(controls.filters)} className={CLEAR_BUTTON_CLASSES}>
                    Limpar filtros
                </button>
            </div>
        </div>
    );
}

function SearchField({ text, onSearch }: Readonly<{ text: string; onSearch(text: string): void }>) {
    return (
        <input
            type="search"
            aria-label="Buscar no caminho"
            value={text}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="Buscar no caminho..."
            className={SEARCH_CLASSES}
        />
    );
}

function ChoiceFilters({ controls, choices }: Readonly<{ controls: ExchangeFilterControls; choices: FilterChoices }>) {
    const { filters, choose } = controls;
    return (
        <>
            <FilterSelect
                label="Status"
                allLabel="Todos os status"
                options={STATUS_OPTIONS}
                value={filters.status}
                onChoose={(value) => choose(FILTER_PARAM.STATUS, value)}
            />
            <FilterSelect
                label="Origem"
                allLabel="Todas as origens"
                options={ORIGIN_OPTIONS}
                value={filters.origin}
                onChoose={(value) => choose(FILTER_PARAM.ORIGIN, value)}
            />
            <FilterSelect
                label="Método"
                allLabel="Todos os métodos"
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
    if (backends.length === 0) return null;
    return (
        <FilterSelect
            label="Backend"
            allLabel="Todos os backends"
            options={optionsOf(backends)}
            value={controls.filters.backend}
            onChoose={(value) => controls.choose(FILTER_PARAM.BACKEND, value)}
        />
    );
}

// A contagem não é anunciada a cada troca nova: num tráfego intenso, o leitor de tela não falaria de outra coisa.
function ExchangeCount({ active, shown, total }: Readonly<{ active: boolean; shown: number; total: number }>) {
    const counted = `${total} ${pluralize(total, EXCHANGE_FORMS)}`;
    return <p className="text-body-sm text-ink-muted">{active ? `${shown} de ${counted}` : counted}</p>;
}
