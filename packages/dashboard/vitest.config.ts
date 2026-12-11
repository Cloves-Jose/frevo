import { defineConfig } from "vitest/config";

// Como no tsconfig.json: os testes leem os outros pacotes do monorepo pelo código-fonte, sem build.
const SOURCE_CONDITION = "@frevo/source";

// O modelo e o transporte são TypeScript sem DOM: rodam no Node, com o fetch e o EventSource trocados por falsos. Os
// componentes (.test.tsx) rodam num DOM simulado, o jsdom.
export default defineConfig({
  resolve: { conditions: [SOURCE_CONDITION] },
  ssr: { resolve: { conditions: [SOURCE_CONDITION] } },
  test: {
    projects: [
      {
        extends: true,
        test: { name: "dashboard", include: ["test/**/*.test.ts"], environment: "node" },
      },
      {
        extends: true,
        test: {
          name: "dashboard-ui",
          include: ["test/**/*.test.tsx"],
          environment: "jsdom",
          setupFiles: ["test/support/dom-setup.ts"],
        },
      },
    ],
  },
});
