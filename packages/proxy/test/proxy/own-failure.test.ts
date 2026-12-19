import net from "node:net";
import { PROXY_ERROR } from "@frevo/events";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { STATUS_CODE } from "../../src/http/status.js";
import { connectToBackend } from "../../src/proxy/backend-connection.js";
import { describeConnectionError } from "../../src/proxy/backend-failure.js";
import { BackendHealth } from "../../src/proxy/backend-health.js";
import { HealthProbes } from "../../src/proxy/health-probe.js";
import { createProxyHandler } from "../../src/proxy/proxy-handler.js";
import { availableIn } from "../support/backend-pool.js";
import { expectHttpResponse } from "../support/handler-response.js";
import { buildRequest } from "../support/http-request.js";
import { settingsFor } from "../support/proxy-settings.js";
import { LOCALHOST } from "../support/tcp-server.js";

// Esgotar de verdade as portas da máquina atrapalharia os outros testes: a conexão falha como o sistema a faria falhar.
vi.mock("../../src/proxy/backend-connection.js", () => ({ connectToBackend: vi.fn() }));

const BACKEND = { host: LOCALHOST, port: 3000 };
const CLIENT = { remoteAddress: LOCALHOST };
const NO_LOCAL_PORT = "EADDRINUSE";

beforeEach(() => {
  vi.mocked(connectToBackend).mockImplementation(() => new net.Socket().destroy(systemError(NO_LOCAL_PORT)));
});

describe("uma falha do próprio frevo ao abrir a conexão", () => {
  it.each(["EADDRINUSE", "EADDRNOTAVAIL", "EMFILE", "ENOBUFS"])("não é atribuída ao backend com %s", (code) => {
    expect(describeConnectionError(systemError(code), BACKEND).error).toBe(PROXY_ERROR.PROXY_INTERNAL_ERROR);
  });

  it("é reconhecida mesmo quando outro endereço do mesmo nome recusou a conexão", () => {
    const error = severalAddresses(["ECONNREFUSED", "EADDRINUSE"]);

    expect(describeConnectionError(error, BACKEND).error).toBe(PROXY_ERROR.PROXY_INTERNAL_ERROR);
  });

  it("não é confundida com uma máquina sem IPv6, em que só o outro endereço diz o que houve", () => {
    const error = severalAddresses(["EADDRNOTAVAIL", "ECONNREFUSED"]);

    expect(describeConnectionError(error, BACKEND).error).not.toBe(PROXY_ERROR.PROXY_INTERNAL_ERROR);
  });

  it("responde 500 e mantém o backend no rodízio", async () => {
    const settings = settingsFor(BACKEND.port);
    const response = expectHttpResponse(await createProxyHandler(settings)(buildRequest({ headers: { host: "localhost" } }), CLIENT));

    expect(response.status).toBe(STATUS_CODE.INTERNAL_SERVER_ERROR);
    expect(availableIn(settings.health)).toHaveLength(1);
  });

  it("não faz a sonda tirar o backend do rodízio", async () => {
    const health = new BackendHealth([BACKEND]);
    const probes = new HealthProbes(health, { intervalMs: 10, timeoutMs: 5 });

    probes.start();
    await vi.waitFor(() => expect(vi.mocked(connectToBackend).mock.calls.length).toBeGreaterThan(2));
    probes.stop();

    expect(availableIn(health)).toEqual([BACKEND]);
  });
});

function systemError(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`connect ${code}`), { code });
}

// O Node tenta cada endereço do nome e junta as falhas num erro só, com o código da primeira.
function severalAddresses(codes: string[]): NodeJS.ErrnoException {
  return Object.assign(new AggregateError(codes.map(systemError)), { code: codes[0] ?? "" });
}
