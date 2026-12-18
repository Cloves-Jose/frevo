import { COMPLETION, FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN, type SimulatedFault } from "@frevo/events";
import type net from "node:net";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { applyChaos, chaosEnvironmentIn, type ChaosEnvironment } from "../../src/chaos/apply-chaos.js";
import type { ChaosSettings } from "../../src/chaos/chaos-settings.js";
import { drawFault } from "../../src/chaos/fault-injection.js";
import type { ConnectionInfo } from "../../src/http/handler.js";
import { discardResponse, type HandlerResponse } from "../../src/http/response.js";
import { createProxyHandler, type ProxySettings } from "../../src/proxy/proxy-handler.js";
import { createHttpServer } from "../../src/server.js";
import { recordTraffic } from "../../src/traffic/traffic-recording.js";
import { acceptWebSocketAndEcho, EVENT_STREAM_HEAD, FIRST_EVENT, findUnusedPort, replyWith, replyWithoutClosing, startFakeBackend, type BackendBehavior, type FakeBackend } from "../support/fake-backend.js";
import { buildRequest, HOST, rawRequest } from "../support/http-request.js";
import { bodyOf, rawResponse, statusOf } from "../support/http-response.js";
import { TEST_LOCALE } from "../support/language.js";
import { lendingOnce, settingsFor, settingsWith } from "../support/proxy-settings.js";
import { receiveUntilClosed, receiveUntilContains } from "../support/tcp-client.js";
import { closeServer, listenOnFreePort, silenceServerLogs } from "../support/tcp-server.js";
import { settingsRecordingTo, TrafficLog } from "../support/traffic.js";

const CLIENT: ConnectionInfo = { remoteAddress: "192.0.2.10" };
const GET = buildRequest({ headers: { host: "localhost:8080" } });
const OK = rawResponse(["HTTP/1.1 200 OK", "Content-Length: 10", "Access-Control-Allow-Origin: *", "Set-Cookie: sid=1"], "0123456789");
const RAW_GET = rawRequest(["GET / HTTP/1.1", HOST]).toString();
const INSTANT: ChaosEnvironment = { random: () => 0, wait: async () => undefined, locale: TEST_LOCALE };

let backend: FakeBackend | undefined;
let proxy: net.Server | undefined;

beforeAll(() => {
  silenceServerLogs();
});

afterEach(async () => {
  await (proxy && closeServer(proxy));
  await backend?.close();
  proxy = undefined;
  backend = undefined;
});

// Com 100%, a falha acontece em toda resposta que pode sofrê-la.
function always(fault: SimulatedFault): ChaosSettings {
  return { faults: { [fault]: 100 } };
}

async function answerOf(behave: BackendBehavior, chaos: ChaosSettings, request = GET): Promise<HandlerResponse> {
  backend = await startFakeBackend(behave);
  return answerThrough(settingsFor(backend.port), chaos, request);
}

async function answerThrough(settings: ProxySettings, chaos: ChaosSettings, request = GET): Promise<HandlerResponse> {
  const response = await applyChaos(createProxyHandler(settings), chaos, INSTANT)(request, CLIENT);
  discardResponse(response);
  return response;
}

describe("drawFault", () => {
  const RATES = { error: 10, drop: 5, cut: 5 };

  it.each([
    { drawn: 0, fault: "error" },
    { drawn: 0.0999, fault: "error" },
    { drawn: 0.1, fault: "drop" },
    { drawn: 0.15, fault: "cut" },
    { drawn: 0.2, fault: undefined },
    { drawn: 0.999, fault: undefined },
  ])("com error=10%, drop=5% e cut=5%, sorteado $drawn dá $fault", ({ drawn, fault }) => {
    expect(drawFault(RATES, () => drawn)).toBe(fault);
  });
});

describe("applyChaos com falhas", () => {
  it("troca a resposta do backend por um 500 do frevo, e registra a que ele deu de verdade", async () => {
    const response = await answerOf(replyWith(OK), always("error"));

    expect(response).toMatchObject({ status: 500, report: { origin: RESPONSE_ORIGIN.PROXY, chaos: { fault: "error" }, fromBackend: { status: 200 } } });
  });

  it("mantém no 500 só o Proxy-Status e os campos de CORS da resposta verdadeira", async () => {
    const response = await answerOf(replyWith(OK), always("error"));

    expect([...(response.headers ?? [])]).toEqual([
      ["access-control-allow-origin", ["*"]],
      ["proxy-status", `frevo; received-status=200; next-hop="127.0.0.1:${backend?.port}"`],
      ["x-frevo-chaos", "fault=error"],
    ]);
  });

  it("responde à queda simulada como a uma de verdade: 502 com o tipo da RFC 9209", async () => {
    const response = await answerOf(replyWith(OK), always("drop"));

    expect(response).toMatchObject({
      status: 502,
      report: { error: { type: PROXY_ERROR.CONNECTION_TERMINATED, hop: FAILED_HOP.FREVO_BACKEND, status: 502 }, chaos: { fault: "drop" } },
    });
    expect(response.headers?.get("proxy-status")).toBe("frevo; error=connection_terminated");
  });

  it.each(["error", "drop"] as const)("na falha %s, o backend atendeu a requisição, e é devolvido ao balanceador", async (fault) => {
    backend = await startFakeBackend(replyWithoutClosing(OK));
    const release = vi.fn();
    await answerThrough(settingsWith(lendingOnce(backend.port, release)), always(fault));

    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
    expect(backend.received).toHaveLength(1);
  });

  it("soma no mesmo cabeçalho a latência e a falha", async () => {
    const response = await answerOf(replyWith(OK), { latency: { latencyMs: 20, jitterMs: 0 }, faults: { drop: 100 } });

    expect(response.headers?.get("x-frevo-chaos")).toBe("latency=20ms, fault=drop");
    expect(response.report?.chaos).toEqual({ latencyMs: 20, fault: "drop" });
  });

  it("não marca nem muda um erro verdadeiro do proxy", async () => {
    const response = await answerThrough(settingsFor(await findUnusedPort()), always("error"));

    expect(response).toMatchObject({ status: 503 });
    expect(response.report?.chaos).toBeUndefined();
  });

  it("não mexe na troca para WebSocket", async () => {
    const request = buildRequest({ headers: { host: "localhost:8080", connection: "Upgrade", upgrade: "websocket" } });

    expect(await answerOf(acceptWebSocketAndEcho("oi"), always("drop"), request)).toMatchObject({ protocol: "websocket" });
  });

  it.each([
    { scenario: "a HEAD", raw: OK, method: "HEAD" },
    { scenario: "com 204", raw: rawResponse(["HTTP/1.1 204 No Content"]), method: "GET" },
    { scenario: "com Content-Length zero", raw: rawResponse(["HTTP/1.1 200 OK", "Content-Length: 0"]), method: "GET" },
  ])("não diz que cortou uma resposta sem corpo: $scenario", async ({ raw, method }) => {
    const response = await answerOf(replyWith(raw), always("cut"), buildRequest({ method, headers: { host: "localhost:8080" } }));

    expect(response.report?.chaos).toBeUndefined();
  });
});

describe("o corpo cortado, visto pelo cliente", () => {
  const log = new TrafficLog();

  // Com a espera do sistema, para a primeira parte do corpo ter tempo de sair.
  async function receiveCut(behave: BackendBehavior, release = vi.fn()): Promise<string> {
    backend = await startFakeBackend(behave);
    const handle = applyChaos(createProxyHandler(settingsWith(lendingOnce(backend.port, release))), always("cut"), chaosEnvironmentIn(TEST_LOCALE));
    proxy = createHttpServer(recordTraffic(handle, settingsRecordingTo(log)));
    return receiveUntilClosed({ port: await listenOnFreePort(proxy), pieces: [RAW_GET] });
  }

  it("recebe o status e o tamanho anunciados, e só a metade do corpo", async () => {
    const received = await receiveCut(replyWith(OK));

    expect(statusOf(received)).toBe("200");
    expect(received).toContain("content-length: 10");
    expect(bodyOf(received)).toBe("01234");
  });

  it("recebe o começo de um stream sem fim, sem o chunk que o encerraria", async () => {
    const received = await receiveCut(replyWithoutClosing(FIRST_EVENT));

    expect(bodyOf(received)).toContain("data");
    expect(bodyOf(received)).not.toContain("0\r\n\r\n");
  });

  it("não recebe nada de um corpo de um byte", async () => {
    expect(bodyOf(await receiveCut(replyWith(rawResponse(["HTTP/1.1 200 OK", "Content-Length: 1"], "x"))))).toBe("");
  });

  it("devolve o backend ao balanceador, mesmo com o resto do corpo por chegar", async () => {
    const release = vi.fn();
    await receiveCut(replyWithoutClosing(FIRST_EVENT), release);

    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
  });

  it("libera o backend quando o cliente vai embora antes do corte", async () => {
    backend = await startFakeBackend(replyWithoutClosing(EVENT_STREAM_HEAD));
    const release = vi.fn();
    proxy = createHttpServer(applyChaos(createProxyHandler(settingsWith(lendingOnce(backend.port, release))), always("cut"), chaosEnvironmentIn(TEST_LOCALE)));
    await receiveUntilContains({ port: await listenOnFreePort(proxy), pieces: [RAW_GET] }, "x-frevo-chaos");

    await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
  });

  it("vira uma troca interrompida no registro do tráfego", async () => {
    await receiveCut(replyWith(OK));

    await vi.waitFor(() => expect(log.finished().outcome?.completion).toBe(COMPLETION.INTERRUPTED));
    expect(log.finished()).toMatchObject({ chaos: { fault: "cut" }, error: { type: PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE, hop: FAILED_HOP.RESPONSE_BODY } });
  });
});
