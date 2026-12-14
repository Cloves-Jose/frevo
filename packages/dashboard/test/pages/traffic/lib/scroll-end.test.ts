import { describe, expect, it } from "vitest";

import { isScrolledToEnd, scrollToEnd } from "../../../../src/pages/traffic/lib/scroll-end";

function area(scrollTop: number): HTMLElement {
  return { scrollHeight: 1000, clientHeight: 300, scrollTop } as HTMLElement;
}

describe("isScrolledToEnd", () => {
  it("reconhece o fim, com uma folga de poucos pixels", () => {
    expect([700, 695].map((scrollTop) => isScrolledToEnd(area(scrollTop)))).toEqual([true, true]);
  });

  it("não está no fim quem subiu", () => {
    expect(isScrolledToEnd(area(100))).toBe(false);
  });

  it("conta a área que ainda não existe como no fim", () => {
    expect(isScrolledToEnd(null)).toBe(true);
  });
});

describe("scrollToEnd", () => {
  it("rola até o fim do conteúdo", () => {
    const scrolled = area(0);

    scrollToEnd(scrolled);

    expect(scrolled.scrollTop).toBe(1000);
  });
});
