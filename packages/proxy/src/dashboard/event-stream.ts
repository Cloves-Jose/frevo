import { Readable } from "node:stream";
import type { OpenEndedBody } from "../http/response.js";
import { serializeServerSentEvent } from "../http/server-sent-events.js";
import { LocalizedError } from "../shared/localized-text.js";
import { optionalField } from "../shared/optional-field.js";
import { DASHBOARD_MESSAGES } from "./messages.js";
import type { StreamMessage, TrafficHub, Unsubscribe } from "./traffic-hub.js";

const MEBIBYTE = 1024 * 1024;
// Folga para o reenvio das 500 trocas guardadas, mais o que chega enquanto o painel lê.
export const DEFAULT_SUBSCRIBER_BUFFER_BYTES = 4 * MEBIBYTE;
const NOT_SUBSCRIBED: Unsubscribe = () => undefined;

export interface SubscriptionOptions {
    // A posição do último evento que o painel já tem: o stream começa pelo seguinte.
    after: number;
    bufferBytes: number;
}

// O corpo da resposta do /api/events: os eventos que o painel perdeu, e depois cada um que chegar, sem fim. Um painel
// que não lê no ritmo dos eventos é desconectado, em vez de acumular memória no frevo: o EventSource reconecta com o
// Last-Event-ID e recebe o estado mais novo das trocas.
export class EventSubscription implements OpenEndedBody {
    private unsubscribe = NOT_SUBSCRIBED;

    constructor(
        private readonly hub: TrafficHub,
        private readonly options: SubscriptionOptions,
    ) {}

    readonly open = (): Readable => {
        const stream = new Readable({ read: () => undefined, highWaterMark: this.options.bufferBytes });
        stream.on("close", this.discard);
        this.hub.entriesAfter(this.options.after).forEach((entry) => this.push(stream, entry));
        this.unsubscribe = this.hub.subscribe((message) => this.push(stream, message));
        return stream;
    };

    readonly discard = (): void => {
        this.unsubscribe();
    };

    // O push devolve false quando o que espera para ser lido passou do limite: o painel ficou para trás.
    private push(stream: Readable, message: StreamMessage): void {
        if (stream.push(serializeMessage(message))) {
            return;
        }
        this.disconnectSlowReader(stream);
    }

    private disconnectSlowReader(stream: Readable): void {
        this.discard();
        stream.destroy(new LocalizedError(DASHBOARD_MESSAGES.slowReader));
    }
}

function serializeMessage({ position, event }: StreamMessage): string {
    const data = JSON.stringify(event.data);
    return serializeServerSentEvent({ ...optionalField("id", position?.toString()), event: event.name, data });
}
