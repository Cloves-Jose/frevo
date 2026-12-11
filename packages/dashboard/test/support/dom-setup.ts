import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// O jsdom não mede layout e não tem o ResizeObserver, que o tooltip do Radix usa para posicionar a seta. Um observador
// que nunca avisa basta: os testes conferem o que aparece, e não onde.
class SilentResizeObserver implements ResizeObserver {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

globalThis.ResizeObserver = SilentResizeObserver;

// Sem os globais do Vitest, o Testing Library não desmonta sozinho o que cada teste montou.
afterEach(() => {
  cleanup();
});
