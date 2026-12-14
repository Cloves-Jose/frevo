import { useSearchParams } from "react-router";

import type { ExchangeFilters } from "./exchange-filters";
import { FILTER_PARAM, readFilters, withFilter, withoutFilters, type ChoiceParam, type FilterChoices } from "./filter-params";

export interface ExchangeFilterControls {
    filters: ExchangeFilters;
    choose(param: ChoiceParam, value: string | undefined): void;
    search(text: string): void;
    clearFilters(): void;
}

// Os filtros lidos da URL a cada desenho. Escolher num select cria uma entrada no histórico (o voltar desfaz); a busca
// substitui a atual, para não criar uma entrada por tecla.
export function useExchangeFilters(choices: FilterChoices): ExchangeFilterControls {
    const [params, setParams] = useSearchParams();
    return {
        filters: readFilters(params, choices),
        choose: (param, value) => setParams((current) => withFilter(current, param, value)),
        search: (text) => setParams((current) => withFilter(current, FILTER_PARAM.SEARCH, text), { replace: true }),
        clearFilters: () => setParams(withoutFilters),
    };
}
