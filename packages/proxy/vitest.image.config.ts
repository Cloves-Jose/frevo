import { defineConfig } from "vitest/config";

// Fora do npm test: precisa do Docker e da imagem já construída.
export default defineConfig({
  test: {
    name: "image",
    include: ["test-image/**/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
