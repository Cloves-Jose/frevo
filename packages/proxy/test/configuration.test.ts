import { FREVO_MODE } from "@frevo/events";
import { describe, expect, it } from "vitest";
import { parseCommandLine, type ProxyOptions } from "../src/cli.js";
import { describeApplicationConfiguration, describeProxyConfiguration } from "../src/configuration.js";

const LIMITS = { requestHeadBytes: 16 * 1024, requestBodyBytes: 1024 * 1024 };
const METHODS = ["GET", "HEAD", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"];

function proxyOptionsOf(args: string[]): ProxyOptions {
  const commandLine = parseCommandLine(args);
  if (!commandLine.ok || commandLine.value.proxy === undefined) {
    throw new Error("Esperava opções de proxy");
  }
  return commandLine.value.proxy;
}

describe("describeApplicationConfiguration", () => {
  it("descreve o modo das rotas da aplicação, só com os limites de tamanho e os métodos aceitos", () => {
    expect(describeApplicationConfiguration()).toEqual({ mode: FREVO_MODE.APPLICATION, limits: LIMITS, methods: METHODS });
  });
});

describe("describeProxyConfiguration", () => {
  it("descreve os padrões quando a linha de comando só dá o backend", () => {
    expect(describeProxyConfiguration(proxyOptionsOf(["--target", "3000"]))).toEqual({
      mode: FREVO_MODE.PROXY,
      limits: LIMITS,
      methods: METHODS,
      proxy: { backends: ["localhost:3000"], strategy: "round-robin", timeouts: { connectMs: 5_000, responseMs: 30_000 }, chaos: {} },
    });
  });

  it("descreve o que a linha de comando escolheu", () => {
    const args = ["--target", "3001", "--target", "3002", "--balance", "least-connections", "--strip-prefix", "/api/", "--rate-limit", "600/m", "--timeout", "2m", "--chaos", "latency=1s"];

    expect(describeProxyConfiguration(proxyOptionsOf(args)).proxy).toEqual({
      backends: ["localhost:3001", "localhost:3002"],
      strategy: "least-connections",
      strippedPrefix: "/api",
      rateLimit: { capacity: 600, refillPerSecond: 10 },
      timeouts: { connectMs: 5_000, responseMs: 120_000 },
      chaos: { latency: { latencyMs: 1_000, jitterMs: 0 } },
    });
  });
});
