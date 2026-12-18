import { RESPONSE_ORIGIN } from "@frevo/events";
import { describe, expect, it } from "vitest";
import { NO_CHAOS } from "../../src/chaos/chaos-settings.js";
import { applyChaos, chaosEnvironmentIn, type ChaosEnvironment } from "../../src/chaos/apply-chaos.js";
import type { ConnectionInfo, RequestHandler } from "../../src/http/handler.js";
import type { HttpResponse } from "../../src/http/response.js";
import type { Random } from "../../src/shared/random.js";
import { recordTraffic } from "../../src/traffic/traffic-recording.js";
import { expectHttpResponse } from "../support/handler-response.js";
import { buildRequest } from "../support/http-request.js";
import { TEST_LOCALE } from "../support/language.js";
import { ManualClock } from "../support/manual-clock.js";
import { settingsRecordingTo, TrafficLog } from "../support/traffic.js";

const CLIENT: ConnectionInfo = { remoteAddress: "192.0.2.10" };
const LATENCY = { latency: { latencyMs: 200, jitterMs: 50 } };
const MIDDLE: Random = () => 0.5;

// Anota as esperas, na ordem em que acontecem em relação ao handler, sem esperar de verdade.
class Timeline {
  readonly steps: string[] = [];

  environmentWith(random: Random = MIDDLE): ChaosEnvironment {
    return { random, locale: TEST_LOCALE, wait: async (ms) => void this.steps.push(`espera ${ms}`) };
  }

  handlerAnswering(response: HttpResponse): RequestHandler {
    return async () => {
      this.steps.push("handler");
      return response;
    };
  }
}

const OK: HttpResponse = { status: 200, headers: new Map([["etag", "x"]]), body: "ok" };

async function answerWithChaos(response = OK, random = MIDDLE): Promise<HttpResponse> {
  const timeline = new Timeline();
  const handle = applyChaos(timeline.handlerAnswering(response), LATENCY, timeline.environmentWith(random));
  return expectHttpResponse(await handle(buildRequest(), CLIENT));
}

describe("applyChaos", () => {
  it("sem chaos pedido, devolve o próprio handler", () => {
    const handle: RequestHandler = async () => OK;

    expect(applyChaos(handle, NO_CHAOS, chaosEnvironmentIn(TEST_LOCALE))).toBe(handle);
  });

  it("espera antes de entregar a requisição ao handler", async () => {
    const timeline = new Timeline();
    await applyChaos(timeline.handlerAnswering(OK), LATENCY, timeline.environmentWith())(buildRequest(), CLIENT);

    expect(timeline.steps).toEqual(["espera 200", "handler"]);
  });

  it.each([
    { drawn: 0, latencyMs: 150 },
    { drawn: 0.5, latencyMs: 200 },
    { drawn: 0.999999, latencyMs: 250 },
  ])("varia a espera pelo jitter: sorteado $drawn, $latencyMs ms", async ({ drawn, latencyMs }) => {
    expect((await answerWithChaos(OK, () => drawn)).report?.chaos).toEqual({ latencyMs });
  });

  it("identifica no cabeçalho a latência que provocou, sem perder os da resposta", async () => {
    expect([...((await answerWithChaos()).headers ?? [])]).toEqual([["etag", "x"], ["x-frevo-chaos", "latency=200ms"]]);
  });

  it("mantém o relato de quem respondeu", async () => {
    const report = { origin: RESPONSE_ORIGIN.BACKEND, backend: "localhost:3000" };

    expect((await answerWithChaos({ ...OK, report })).report).toEqual({ ...report, chaos: { latencyMs: 200 } });
  });

  it("espera de verdade com o relógio do sistema", async () => {
    const started = performance.now();
    await applyChaos(async () => OK, { latency: { latencyMs: 30, jitterMs: 0 } }, chaosEnvironmentIn(TEST_LOCALE))(buildRequest(), CLIENT);

    // Uma folga para o arredondamento do timer, que pode disparar até 1 ms antes.
    expect(performance.now() - started).toBeGreaterThanOrEqual(28);
  });

  it("entra no evento da troca, e o tempo até o primeiro byte a inclui", async () => {
    const log = new TrafficLog();
    const clock = new ManualClock();
    const environment: ChaosEnvironment = { random: MIDDLE, locale: TEST_LOCALE, wait: async (ms) => clock.advance(ms) };
    await recordTraffic(applyChaos(async () => OK, LATENCY, environment), settingsRecordingTo(log, { clock }))(buildRequest(), CLIENT);

    expect(log.started()).toMatchObject({ chaos: { latencyMs: 200 }, timings: { firstByteMs: 200 } });
  });
});
