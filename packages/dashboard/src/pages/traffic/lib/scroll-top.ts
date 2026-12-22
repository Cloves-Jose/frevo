// Uma folga de poucos pixels: o arredondamento da rolagem não deve tirar a lista do topo.
const TOP_TOLERANCE_PX = 8;

// Uma área ainda não montada conta como no topo: a lista mostra as trocas novas.
export function isScrolledToTop(area: HTMLElement | null): boolean {
    if (area === null) return true;
    return area.scrollTop <= TOP_TOLERANCE_PX;
}

export function scrollToTop(area: HTMLElement | null): void {
    if (area !== null) area.scrollTop = 0;
}

// Desce a rolagem pela altura do que entrou em cima: o que estava à vista continua no mesmo lugar da tela.
export function scrollDownBy(area: HTMLElement | null, heightPx: number): void {
    if (area !== null && heightPx > 0) area.scrollTop += heightPx;
}
