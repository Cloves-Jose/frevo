import { describe, expect, it } from "vitest";

import { isScrolledToTop, scrollDownBy, scrollToTop } from "../../../../src/pages/traffic/lib/scroll-top";

function area(scrollTop: number): HTMLElement {
  return { scrollHeight: 1000, clientHeight: 300, scrollTop } as HTMLElement;
}

describe("isScrolledToTop", () => {
  it("reconhece o topo, com uma folga de poucos pixels", () => {
    expect([0, 6].map((scrollTop) => isScrolledToTop(area(scrollTop)))).toEqual([true, true]);
  });

  it("não está no topo quem desceu", () => {
    expect(isScrolledToTop(area(100))).toBe(false);
  });

  it("conta a área que ainda não existe como no topo", () => {
    expect(isScrolledToTop(null)).toBe(true);
  });
});

describe("scrollToTop", () => {
  it("rola até o começo do conteúdo", () => {
    const scrolled = area(400);

    scrollToTop(scrolled);

    expect(scrolled.scrollTop).toBe(0);
  });
});

describe("scrollDownBy", () => {
  it("desce a rolagem pela altura dada", () => {
    const scrolled = area(100);

    scrollDownBy(scrolled, 96);

    expect(scrolled.scrollTop).toBe(196);
  });
});
