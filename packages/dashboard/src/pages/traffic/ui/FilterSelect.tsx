import { ChevronDown } from "lucide-react";

import type { FilterOption } from "../config/filter-options";
import { SELECT_CLASSES } from "./filter-styles";

// A opção que deixa tudo passar: sem valor, o filtro sai da URL.
const ALL = "";

interface FilterSelectProps {
    label: string;
    allLabel: string;
    options: readonly FilterOption[];
    value: string | undefined;
    onChoose(value: string): void;
}

// Um filtro de uma opção por vez, com o select do navegador: o teclado e o leitor de tela já sabem usá-lo. Sem
// escolha, ele mostra a opção de todos ("Todos os status"), que diz ao mesmo tempo o filtro e o valor.
export function FilterSelect({ label, allLabel, options, value, onChoose }: Readonly<FilterSelectProps>) {
    return (
        <div className="relative w-44 shrink-0">
            <select aria-label={label} value={value ?? ALL} onChange={(event) => onChoose(event.target.value)} className={SELECT_CLASSES}>
                <option value={ALL}>{allLabel}</option>
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
            <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-ink-muted" />
        </div>
    );
}
