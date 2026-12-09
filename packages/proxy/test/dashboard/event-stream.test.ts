import type { Readable } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_SUBSCRIBER_BUFFER_BYTES, EventSubscription, type SubscriptionOptions } from "../../src/dashboard/event-stream.js";
import { TrafficHub } from "../../src/dashboard/traffic-hub.js";
import { buildMetricsSample } from "../support/dashboard-sources.js";
import { buildExchangeEvent } from "../support/exchange-event.js";

// Menor que um evento: o primeiro push já passa do limite, como se o painel tivesse parado de ler.
const TINY_BUFFER_BYTES = 1;

type TestSubscription = Pick<SubscriptionOptions, "after"> & Partial<SubscriptionOptions>;

function subscribe(hub: TrafficHub, { after, bufferBytes = DEFAULT_SUBSCRIBER_BUFFER_BYTES }: TestSubscription): EventSubscription {
  return new EventSubscription(hub, { after, bufferBytes });
}

// Lê o que já está esperando no stream, sem esperar mais nada chegar.
function readBuffered(stream: Readable): string {
  return String(stream.read(stream.readableLength) ?? "");
}

function hubWithEvents(...ids: string[]): TrafficHub {
  const hub = new TrafficHub();
  ids.forEach((id) => hub.record(buildExchangeEvent(id)));
  return hub;
}

// Os eventos continuam chegando à assinatura; o espião só observa quando ela é cancelada.
function spyOnUnsubscribe(hub: TrafficHub): () => void {
  const unsubscribe = vi.fn();
  const subscribe = hub.subscribe.bind(hub);
  vi.spyOn(hub, "subscribe").mockImplementation((listener) => unsubscribe.mockImplementation(subscribe(listener)));
  return unsubscribe;
}

describe("EventSubscription", () => {
  it("serializa cada evento no formato do SSE, com a posição como id", () => {
    const stream = subscribe(hubWithEvents("a"), { after: 0 }).open();

    expect(readBuffered(stream)).toBe(`id: 1\nevent: exchange\ndata: ${JSON.stringify(buildExchangeEvent("a"))}\n\n`);
  });

  it("envia as métricas sem id, para não mudar de onde a reconexão continua", () => {
    const hub = new TrafficHub();
    const stream = subscribe(hub, { after: 0 }).open();

    hub.publishMetrics(buildMetricsSample());

    expect(readBuffered(stream)).toBe(`event: metrics
data: ${JSON.stringify(buildMetricsSample())}

`);
  });

  it("reenvia só o que veio depois da posição dada", () => {
    const stream = subscribe(hubWithEvents("a", "b"), { after: 1 }).open();

    expect(readBuffered(stream)).toMatch(/^id: 2\n[^]*"id":"b"[^]*\n\n$/);
  });

  it("depois do reenvio, entrega os eventos que chegam", () => {
    const hub = hubWithEvents("a");
    const stream = subscribe(hub, { after: 1 }).open();

    hub.record(buildExchangeEvent("b"));

    expect(readBuffered(stream)).toMatch(/^id: 2\n/);
  });

  it("derruba o stream, com erro, quando o painel não lê no ritmo dos eventos", async () => {
    const hub = new TrafficHub();
    const stream = subscribe(hub, { after: 0, bufferBytes: TINY_BUFFER_BYTES }).open();
    const failure = new Promise((resolve) => stream.on("error", resolve));

    hub.record(buildExchangeEvent("a"));

    await expect(failure).resolves.toBeInstanceOf(Error);
  });

  it("cancela a assinatura do painel que ficou para trás", () => {
    const hub = new TrafficHub();
    const unsubscribe = spyOnUnsubscribe(hub);
    subscribe(hub, { after: 0, bufferBytes: TINY_BUFFER_BYTES }).open().on("error", () => undefined);

    hub.record(buildExchangeEvent("a"));

    expect(unsubscribe).toHaveBeenCalled();
  });

  it("cancela a assinatura quando o corpo é descartado", () => {
    const hub = new TrafficHub();
    const unsubscribe = spyOnUnsubscribe(hub);
    const subscription = subscribe(hub, { after: 0 });
    subscription.open();

    subscription.discard();

    expect(unsubscribe).toHaveBeenCalled();
  });

  it("cancela a assinatura quando o stream fecha", async () => {
    const hub = new TrafficHub();
    const unsubscribe = spyOnUnsubscribe(hub);
    const stream = subscribe(hub, { after: 0 }).open();
    const closed = new Promise((resolve) => stream.on("close", resolve));

    stream.destroy();
    await closed;

    expect(unsubscribe).toHaveBeenCalled();
  });
});
