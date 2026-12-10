import { defineConfig } from "vitest/config";

// Cada pacote com testes tem o seu vitest.config.ts; daqui, o npm test roda todos.
export default defineConfig({
  test: {
    projects: ["packages/proxy", "packages/dashboard"],
  },
});
