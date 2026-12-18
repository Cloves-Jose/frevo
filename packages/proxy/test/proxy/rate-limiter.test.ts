import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ConnectionInfo, RequestHandler } from "../../src/http/handler.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { limitRateTo, parseRateLimit, RateLimiter, UNLIMITED } from "../../src/proxy/rate-limiter.js";
import type { RateLimit } from "../../src/proxy/token-bucket.js";
import { buildRequest } from "../support/http-request.js";
import { LogBook } from "../support/log-book.js";
import { ManualClock } from "../support/manual-clock.js";
import { silenceServerLogs } from "../support/tcp-server.js";
import { expectingHttpResponses } from "../support/handler-response.js";
import { explainingTo, saying } from "../support/language.js";

// Uma requisição de cada vez, reposta a cada 2 s: o segundo pedido seguido já passa do limite.
const ONE_EVERY_TWO_SECONDS: RateLimit = { capacity: 1, refillPerSecond: 0.5 };
// 192.0.2.0/24 é reservado para documentação e testes (RFC 5737).
const BROWSER: ConnectionInfo = { remoteAddress: "192.0.2.10" };
const OTHER_BROWSER: ConnectionInfo = { remoteAddress: "192.0.2.20" };
const REQUEST = buildRequest();
const ANSWER_OK: RequestHandler = async () => ({ status: STATUS_CODE.OK, body: "ok" });

beforeAll(() => {
  silenceServerLogs();
});

describe("limitRateTo", () => {
  it("guarda o limite, para a configuração mostrada no painel", () => {
    expect(limitRateTo(ONE_EVERY_TWO_SECONDS, new ManualClock().read).limit).toEqual(ONE_EVERY_TWO_SECONDS);
  });

  it("encaminha a requisição enquanto o cliente tem fichas", async () => {
    const handle = expectingHttpResponses(limitRateTo(ONE_EVERY_TWO_SECONDS, new ManualClock().read)(ANSWER_OK, explainingTo(new LogBook())));

    expect((await handle(REQUEST, BROWSER)).status).toBe(STATUS_CODE.OK);
  });

  it("sem fichas, responde 429 com o Retry-After em segundos inteiros, arredondado para cima", async () => {
    const clock = new ManualClock();
    const handle = expectingHttpResponses(limitRateTo(ONE_EVERY_TWO_SECONDS, clock.read)(ANSWER_OK, explainingTo(new LogBook())));
    await handle(REQUEST, BROWSER);
    clock.advance(800);

    const response = await handle(REQUEST, BROWSER);

    expect(response.status).toBe(STATUS_CODE.TOO_MANY_REQUESTS);
    expect(response.headers?.get("retry-after")).toBe("2");
  });

  it("loga a recusa com a explicação e o requestId da requisição", async () => {
    const logger = new LogBook();
    const handle = limitRateTo(ONE_EVERY_TWO_SECONDS, new ManualClock().read)(ANSWER_OK, explainingTo(logger));
    const request = buildRequest({ headers: { "x-request-id": "pedido-42" } });
    await handle(request, BROWSER);

    await handle(request, BROWSER);

    expect(logger.last()).toEqual({
      level: "warn",
      message: expect.stringMatching(/^Resposta 429 do proxy: O frevo recusou a requisição/),
      fields: { requestId: "pedido-42", status: 429, retryAfterSeconds: 2 },
    });
  });

  it("conta no Proxy-Status que a recusa foi do frevo", async () => {
    const handle = expectingHttpResponses(limitRateTo(ONE_EVERY_TWO_SECONDS, new ManualClock().read)(ANSWER_OK, explainingTo(new LogBook())));
    await handle(REQUEST, BROWSER);

    expect((await handle(REQUEST, BROWSER)).headers?.get("proxy-status")).toBe("frevo; error=http_request_denied");
  });

  it("explica que a recusa veio do proxy, e quando tentar de novo", async () => {
    const handle = expectingHttpResponses(limitRateTo(ONE_EVERY_TWO_SECONDS, new ManualClock().read)(ANSWER_OK, explainingTo(new LogBook())));
    await handle(REQUEST, BROWSER);

    expect(String((await handle(REQUEST, BROWSER)).body)).toBe(
      "O frevo recusou a requisição antes de encaminhá-la: o limite de requisições (1 de uma vez) foi atingido. Tente de novo em 2 s\n",
    );
  });

  it("não encaminha a requisição recusada", async () => {
    const handle = vi.fn(ANSWER_OK);
    const limited = limitRateTo(ONE_EVERY_TWO_SECONDS, new ManualClock().read)(handle, explainingTo(new LogBook()));
    await limited(REQUEST, BROWSER);
    await limited(REQUEST, BROWSER);

    expect(handle).toHaveBeenCalledOnce();
  });

  it("dá a cada cliente o seu próprio balde", async () => {
    const handle = expectingHttpResponses(limitRateTo(ONE_EVERY_TWO_SECONDS, new ManualClock().read)(ANSWER_OK, explainingTo(new LogBook())));
    await handle(REQUEST, BROWSER);

    expect((await handle(REQUEST, OTHER_BROWSER)).status).toBe(STATUS_CODE.OK);
  });
});

describe("UNLIMITED", () => {
  it("não tem limite a mostrar", () => {
    expect(UNLIMITED.limit).toBeUndefined();
  });

  it("devolve o próprio handler, sem limite", () => {
    expect(UNLIMITED(ANSWER_OK, explainingTo(new LogBook()))).toBe(ANSWER_OK);
  });
});

describe("RateLimiter", () => {
  it("esquece os clientes cujo balde voltou a encher", () => {
    const clock = new ManualClock();
    const limiter = new RateLimiter(ONE_EVERY_TWO_SECONDS, clock.read);
    limiter.take(BROWSER.remoteAddress);
    clock.advance(2_000);
    limiter.take(OTHER_BROWSER.remoteAddress);

    expect(limiter.countTrackedClients()).toBe(1);
  });

  it("guarda o balde de quem ainda não recuperou todas as fichas", () => {
    const clock = new ManualClock();
    const limiter = new RateLimiter(ONE_EVERY_TWO_SECONDS, clock.read);
    limiter.take(OTHER_BROWSER.remoteAddress);
    clock.advance(1_000);
    limiter.take(BROWSER.remoteAddress);
    clock.advance(1_000);
    limiter.take(OTHER_BROWSER.remoteAddress);

    expect(limiter.countTrackedClients()).toBe(2);
  });
});

describe("parseRateLimit", () => {
  it.each([
    { text: "10/s", limit: { capacity: 10, refillPerSecond: 10 } },
    { text: "600/m", limit: { capacity: 600, refillPerSecond: 10 } },
    { text: "1/m", limit: { capacity: 1, refillPerSecond: 1 / 60 } },
  ])("lê $text como uma rajada do tamanho do número, reposta ao longo do período", ({ text, limit }) => {
    expect(parseRateLimit(text)).toEqual({ ok: true, value: limit });
  });

  it.each(["10", "0/s", "010/s", "10/h", "-1/s", "1.5/s", "10/s ", "1000000/s"])("recusa %j", (text) => {
    expect(parseRateLimit(text)).toEqual({
      ok: false,
      error: saying(`Limite inválido: "${text}". Use requisições por segundo ou por minuto, como 10/s ou 600/m`),
    });
  });
});
