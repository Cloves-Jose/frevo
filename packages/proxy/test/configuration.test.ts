import { FREVO_MODE } from "@frevo/events";
import { describe, expect, it } from "vitest";
import { describeConfiguration } from "../src/configuration.js";
import { resolved, settingsOf } from "./support/settings.js";

const LIMITS = { requestHeadBytes: 16 * 1024, requestBodyBytes: 1024 * 1024 };
const METHODS = ["GET", "HEAD", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"];

describe("describeConfiguration", () => {
  it("descreve o modo das rotas da aplicação, só com os limites de tamanho e os métodos aceitos", () => {
    expect(describeConfiguration(settingsOf([]))).toEqual({ mode: FREVO_MODE.APPLICATION, limits: LIMITS, methods: METHODS });
  });

  it("descreve o limite do corpo e o prazo de conexão do arquivo", () => {
    const settings = resolved({ targets: ["3000"], maxBody: "10mb", connectTimeout: "1s" });

    expect(describeConfiguration(settings)).toMatchObject({
      limits: { requestBodyBytes: 10 * 1024 * 1024 },
      proxy: { timeouts: { connectMs: 1_000 } },
    });
  });

  it("descreve os padrões quando a linha de comando só dá o backend", () => {
    expect(describeConfiguration(settingsOf(["--target", "3000"]))).toEqual({
      mode: FREVO_MODE.PROXY,
      limits: LIMITS,
      methods: METHODS,
      proxy: { backends: ["localhost:3000"], routes: [{ prefix: "/", backends: ["localhost:3000"], strategy: "round-robin" }], timeouts: { connectMs: 5_000, responseMs: 30_000 }, reuseConnections: true, chaos: {} },
    });
  });

  it("descreve o que a linha de comando escolheu", () => {
    const args = ["--target", "3001", "--target", "3002", "--balance", "least-connections", "--strip-prefix", "/api/", "--rate-limit", "600/m", "--timeout", "2m", "--chaos", "latency=1s"];

    expect(describeConfiguration(settingsOf(args)).proxy).toEqual({
      backends: ["localhost:3001", "localhost:3002"],
      routes: [{ prefix: "/", backends: ["localhost:3001", "localhost:3002"], strategy: "least-connections" }],
      strippedPrefix: "/api",
      rateLimit: { capacity: 600, refillPerSecond: 10 },
      timeouts: { connectMs: 5_000, responseMs: 120_000 },
      reuseConnections: true,
      chaos: { latency: { latencyMs: 1_000, jitterMs: 0 } },
    });
  });

  it("descreve cada rota, e uma vez só o backend que atende duas", () => {
    const routes = { "/api": { targets: ["3000", "3001"], rewriteTo: "/v1/" }, "/": { targets: ["3001"] } };

    expect(describeConfiguration(resolved({ routes })).proxy).toMatchObject({
      backends: ["localhost:3000", "localhost:3001"],
      routes: [
        { prefix: "/api", backends: ["localhost:3000", "localhost:3001"], rewriteTo: "/v1" },
        { prefix: "/", backends: ["localhost:3001"] },
      ],
    });
  });
});
