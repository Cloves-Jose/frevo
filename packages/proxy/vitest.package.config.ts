import { defineConfig } from "vitest/config";

// Fora do npm test: empacota, instala e roda o pacote de verdade, e por isso precisa do build e leva alguns segundos.
const INSTALL_TIMEOUT_MS = 120_000;

export default defineConfig({
  test: {
    name: "package",
    include: ["test-package/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: INSTALL_TIMEOUT_MS,
  },
});
