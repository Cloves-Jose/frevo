import { defineConfig } from "vitest/config";

// Como no tsconfig.json: os testes leem os outros pacotes do monorepo pelo código-fonte, sem build.
const SOURCE_CONDITION = "@frevo/source";

export default defineConfig({
  resolve: { conditions: [SOURCE_CONDITION] },
  ssr: { resolve: { conditions: [SOURCE_CONDITION] } },
  test: {
    name: "proxy",
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
