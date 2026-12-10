import { defineConfig } from "vitest/config";

// Como no tsconfig.json: os testes leem os outros pacotes do monorepo pelo código-fonte, sem build.
const SOURCE_CONDITION = "@frevo/source";

// O estado do tráfego e a conexão são TypeScript sem DOM: rodam no Node, com o fetch e o EventSource trocados por falsos.
export default defineConfig({
  resolve: { conditions: [SOURCE_CONDITION] },
  ssr: { resolve: { conditions: [SOURCE_CONDITION] } },
  test: {
    name: "dashboard",
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
