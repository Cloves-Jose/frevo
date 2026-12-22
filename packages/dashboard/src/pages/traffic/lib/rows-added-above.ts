// Um item da lista, pela chave que não muda enquanto ele está nela.
export interface KeyedRow {
    id: string;
}

const NOT_FOUND_INDEX = -1;

// Quantas linhas entraram acima da que era a primeira: a posição dela na lista nova. Sem ela (a lista limpa, um filtro
// que a escondeu, a primeira vez), nenhuma.
export function countRowsAddedAbove(rows: readonly KeyedRow[], previousFirstId: string | undefined): number {
    const index = rows.findIndex(({ id }) => id === previousFirstId);
    return index === NOT_FOUND_INDEX ? 0 : index;
}
