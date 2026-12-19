import { ATTEMPT_RESPONDED, COMPLETION, CONNECTION_USE, FAILED_HOP, PROXY_ERROR, RESPONSE_ORIGIN } from "@frevo/events";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ConnectionInfo, RequestHandler } from "../../src/http/handler.js";
import { discardResponse } from "../../src/http/response.js";
import { createProxyHandler, type ProxySettings } from "../../src/proxy/proxy-handler.js";
import { limitRateTo } from "../../src/proxy/rate-limiter.js";
import { recordTraffic } from "../../src/traffic/traffic-recording.js";
import { findUnusedPort, replyWith, replyWithoutClosing, resetConnection, startFakeBackend, type BackendBehavior, type FakeBackend } from "../support/fake-backend.js";
import { expectHttpResponse } from "../support/handler-response.js";
import { buildRequest } from "../support/http-request.js";
import { rawResponse } from "../support/http-response.js";
import { stripperOf } from "../support/path-rewrite.js";
import { settingsAcross, settingsFor } from "../support/proxy-settings.js";
import { readBodyStream } from "../support/response-body.js";
import { LogBook } from "../support/log-book.js";
import { ManualClock } from "../support/manual-clock.js";
import { LOCALHOST, silenceServerLogs } from "../support/tcp-server.js";
import { settingsRecordingTo, TrafficLog } from "../support/traffic.js";
import { refusedBecause } from "../support/backend-outage.js";
import { explainingTo } from "../support/language.js";

// 192.0.2.0/24 é reservado para documentação e testes (RFC 5737).
const BROWSER: ConnectionInfo = { remoteAddress: "192.0.2.10" };
const GET_USERS = buildRequest({ target: "/api/users", headers: { host: "localhost:8080" } });
const CREATED = rawResponse(["HTTP/1.1 201 Created", "Content-Length: 2"], "ok");
const KEPT_ALIVE = rawResponse(["HTTP/1.1 200 Tudo certo", "Content-Length: 2", "Keep-Alive: timeout=5", "Set-Cookie: a=1", "Set-Cookie: b=2"], "ok");
// Anuncia 10 bytes, manda 3 e fecha a conexão.
const CUT_BODY = rawResponse(["HTTP/1.1 200 OK", "Content-Length: 10"], "abc");

const HANG_UP_DELAY_MS = 30;
// Um timer do Node pode vencer um pouco antes, pelo relógio de alta resolução.
const TIMER_SLACK_MS = 5;

let backend: FakeBackend | undefined;
let secondBackend: FakeBackend | undefined;

beforeAll(() => {
  silenceServerLogs();
});

afterEach(async () => {
  await backend?.close();
  await secondBackend?.close();
  backend = undefined;
  secondBackend = undefined;
});

describe("o proxy no registro do tráfego", () => {
  it("relata o backend que respondeu, quanto a conexão levou para abrir e quando a requisição saiu", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const log = new TrafficLog();

    discardResponse(await recordingProxy(settingsFor(backend.port), log)(GET_USERS, BROWSER));

    const answering = `${LOCALHOST}:${backend.port}`;
    const attemptTimings = { connectMs: expect.any(Number), sentMs: expect.any(Number) };
    expect(log.started()).toMatchObject({
      backend: answering,
      attempts: [{ backend: answering, outcome: ATTEMPT_RESPONDED, connection: CONNECTION_USE.NEW, ...attemptTimings }],
      response: { status: 201, origin: RESPONSE_ORIGIN.BACKEND },
      timings: attemptTimings,
    });
  });

  it("relata a cabeça da resposta como veio do backend, com os campos que só valem para a conexão com ele", async () => {
    backend = await startFakeBackend(replyWith(KEPT_ALIVE));
    const log = new TrafficLog();

    discardResponse(await recordingProxy(settingsFor(backend.port), log)(GET_USERS, BROWSER));

    expect(log.started().response.fromBackend).toEqual({
      status: 200,
      reason: "Tudo certo",
      headers: [["content-length", "2"], ["keep-alive", "timeout=5"], ["set-cookie", "a=1"], ["set-cookie", "b=2"]],
    });
  });

  it("relata os tempos da tentativa que falhou depois de a conexão abrir", async () => {
    backend = await startFakeBackend(resetConnection);
    const log = new TrafficLog();

    await recordingProxy(settingsFor(backend.port), log)(GET_USERS, BROWSER);

    expect(log.finished()).toMatchObject({ response: { status: 502 }, timings: { connectMs: expect.any(Number) } });
    expect(log.finished().response).not.toHaveProperty("fromBackend");
  });

  it("relata a requisição como foi enviada: o caminho reescrito e os campos do proxy, com o X-Request-Id", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const log = new TrafficLog();

    discardResponse(await recordingProxy(settingsFor(backend.port, stripperOf("/api")), log)(GET_USERS, BROWSER));

    const forwarded = log.started().request?.forwarded;
    expect(forwarded?.target).toBe("/users");
    expect(forwarded?.headers).toEqual(expect.arrayContaining([["x-request-id", log.started().requestId], ["x-forwarded-prefix", "/api"]]));
  });

  it("relata o Content-Length que o frevo calculou, e não o enquadramento que o cliente usou", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const upload = buildRequest({ method: "POST", headers: { host: "localhost:8080", "transfer-encoding": "chunked" }, body: "olá" });
    const log = new TrafficLog();

    discardResponse(await recordingProxy(settingsFor(backend.port), log)(upload, BROWSER));

    const sent = new Map(log.started().request?.forwarded?.headers);
    expect(sent.get("content-length")).toBe("4");
    expect(sent.has("transfer-encoding")).toBe(false);
  });

  it("relata que a conexão foi reaproveitada, sem tempo para abrir", async () => {
    backend = await startFakeBackend(replyWithoutClosing(CREATED));
    const log = new TrafficLog();

    await askTwice(recordingProxy(settingsFor(backend.port), log));

    expect(log.finished().attempts).toEqual([
      { backend: `${LOCALHOST}:${backend.port}`, outcome: ATTEMPT_RESPONDED, connection: CONNECTION_USE.REUSED, connectMs: 0, sentMs: expect.any(Number) },
    ]);
  });

  it("relata numa tentativa só a conexão que precisou ser trocada, com o tempo perdido na primeira", async () => {
    backend = await startFakeBackend(hangUpOnSecondRequest());
    const log = new TrafficLog();

    await askTwice(recordingProxy(settingsFor(backend.port), log));

    const { attempts } = log.finished();
    expect(attempts).toEqual([expect.objectContaining({ outcome: ATTEMPT_RESPONDED, connection: CONNECTION_USE.REPLACED })]);
    expect(attempts[0]?.connectMs).toBeGreaterThanOrEqual(HANG_UP_DELAY_MS - TIMER_SLACK_MS);
  });

  it("relata cada tentativa, inclusive a do backend que recusou a conexão", async () => {
    secondBackend = await startFakeBackend(replyWith(CREATED));
    const refusing = await findUnusedPort();
    const log = new TrafficLog();

    discardResponse(await recordingProxy(settingsAcross("round-robin", [refusing, secondBackend.port]), log)(GET_USERS, BROWSER));

    expect(log.started().attempts.map((attempt) => attempt.outcome)).toEqual([PROXY_ERROR.CONNECTION_REFUSED, ATTEMPT_RESPONDED]);
  });

  it("relata o 503 como erro do proxy no caminho até o backend, sem nada enviado", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const settings = settingsFor(backend.port);
    settings.health.listAll().forEach((address) => settings.health.markDown(address, refusedBecause("O backend caiu")));
    const log = new TrafficLog();

    await recordingProxy(settings, log)(GET_USERS, BROWSER);

    expect(log.finished()).toMatchObject({
      attempts: [],
      response: { status: 503, origin: RESPONSE_ORIGIN.PROXY },
      error: { type: PROXY_ERROR.DESTINATION_UNAVAILABLE, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO_BACKEND, status: 503 },
    });
    expect(log.finished().request).not.toHaveProperty("forwarded");
  });

  it("marca como resposta incompleta do backend o corpo que cai no meio", async () => {
    backend = await startFakeBackend(replyWith(CUT_BODY));
    const log = new TrafficLog();
    const response = expectHttpResponse(await recordingProxy(settingsFor(backend.port), log)(GET_USERS, BROWSER));

    await expect(readBodyStream(response.body)).rejects.toThrow();

    await vi.waitFor(() => expect(log.finished()).toMatchObject({
      outcome: { completion: COMPLETION.INTERRUPTED, bodyBytes: 3 },
      error: { type: PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE, origin: RESPONSE_ORIGIN.BACKEND, hop: FAILED_HOP.RESPONSE_BODY, status: 200 },
    }));
  });

  it("relata o 429 como uma decisão do próprio proxy, antes de qualquer backend", async () => {
    backend = await startFakeBackend(replyWith(CREATED));
    const log = new TrafficLog();
    const limited = limitRateTo({ capacity: 1, refillPerSecond: 1 }, new ManualClock().read)(createProxyHandler(settingsFor(backend.port)), explainingTo(new LogBook()));
    const handle = recordTraffic(limited, settingsRecordingTo(log, { origin: RESPONSE_ORIGIN.PROXY }));

    discardResponse(await handle(GET_USERS, BROWSER));
    await handle(GET_USERS, BROWSER);

    expect(log.finished().error).toEqual({ type: PROXY_ERROR.HTTP_REQUEST_DENIED, origin: RESPONSE_ORIGIN.PROXY, hop: FAILED_HOP.FREVO, status: 429 });
  });
});

// A segunda só sai depois que o corpo da primeira passou inteiro, e a conexão dela ficou livre.
async function askTwice(handle: RequestHandler): Promise<void> {
  await readBodyStream(expectHttpResponse(await handle(GET_USERS, BROWSER)).body);
  await readBodyStream(expectHttpResponse(await handle(GET_USERS, BROWSER)).body);
}

// Responde à primeira requisição, demora a derrubar a conexão na segunda, e responde à repetição dela.
function hangUpOnSecondRequest(): BackendBehavior {
  const answer = replyWithoutClosing(CREATED);
  const behaviors = [answer, (socket) => setTimeout(() => socket.destroy(), HANG_UP_DELAY_MS), answer] satisfies BackendBehavior[];
  const remaining = behaviors.values();
  return (socket) => remaining.next().value?.(socket);
}

function recordingProxy(settings: ProxySettings, log: TrafficLog): RequestHandler {
  return recordTraffic(createProxyHandler(settings), settingsRecordingTo(log, { origin: RESPONSE_ORIGIN.PROXY }));
}
