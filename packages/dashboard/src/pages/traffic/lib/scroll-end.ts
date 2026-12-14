// Uma folga de poucos pixels: o arredondamento da rolagem não deve tirar a lista do fim.
const END_TOLERANCE_PX = 8;

// Uma área sem nada a rolar (ou ainda não montada) conta como no fim: a lista segue as trocas novas.
export function isScrolledToEnd(area: HTMLElement | null): boolean {
    if (area === null) return true;
    return area.scrollHeight - area.scrollTop - area.clientHeight <= END_TOLERANCE_PX;
}

export function scrollToEnd(area: HTMLElement | null): void {
    if (area !== null) area.scrollTop = area.scrollHeight;
}
