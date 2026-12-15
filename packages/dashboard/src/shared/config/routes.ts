// Os caminhos das telas do painel, num lugar só: as rotas do app e os links do menu leem daqui.
export const ROUTE_PATH = {
    OVERVIEW: "/",
    TRAFFIC: "/traffic",
    EXCHANGE: "/traffic/:exchangeId",
} as const;

// O endereço do detalhe de uma troca, pelo id dela.
export function exchangePathOf(exchangeId: string): string {
    return `${ROUTE_PATH.TRAFFIC}/${encodeURIComponent(exchangeId)}`;
}
