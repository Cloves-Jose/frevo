import { COMPLETION, type Completion, type ExchangeOutcome } from "@frevo/events";
import { pipeline, Transform, type Readable, type TransformCallback } from "node:stream";
import { isInMemoryBody, type OpenEndedBody, type ResponseBody, type StreamedBody } from "../http/response.js";

// Chamado uma única vez, quando a troca termina, com o desfecho.
export type OutcomeListener = (outcome: ExchangeOutcome) => void;

// O mesmo corpo, medido enquanto passa, sem ser guardado. Um corpo em memória já está completo quando a resposta
// sai do handler.
export function meterBody(body: ResponseBody, onEnd: OutcomeListener): ResponseBody {
    if (isInMemoryBody(body)) {
        return reportInMemoryBody(body, onEnd);
    }
    return new BodyMeter(body, onEnd).toBody();
}

function reportInMemoryBody(body: string | Buffer, onEnd: OutcomeListener): ResponseBody {
    onEnd({ completion: COMPLETION.COMPLETE, bodyBytes: Buffer.byteLength(body) });
    return body;
}

// Fica entre a fonte do corpo e quem o escreve no socket. O pipeline liga os dois sentidos: a falha da fonte chega a
// quem lê (que derruba a conexão do cliente), e quem lê e desiste (o cliente foi embora) encerra a fonte.
class BodyMeter {
    private bodyBytes = 0;
    private opened = false;
    private sourceFailed = false;
    private settled = false;

    constructor(
        private readonly source: StreamedBody | OpenEndedBody,
        private readonly onEnd: OutcomeListener,
    ) {}

    // Com o mesmo tamanho anunciado, quando há um: o enquadramento da resposta não muda.
    toBody(): StreamedBody | OpenEndedBody {
        return { ...this.source, open: () => this.open(), discard: () => this.discard() };
    }

    private open(): Readable {
        this.opened = true;
        const source = this.source.open();
        const counter = new Transform({ transform: (chunk: Buffer, _encoding, done) => this.count(chunk, done) });
        source.once("error", () => (this.sourceFailed = true));
        counter.once("close", () => this.settle(this.completionOf(counter)));
        pipeline(source, counter, () => undefined);
        return counter;
    }

    private count(chunk: Buffer, done: TransformCallback): void {
        this.bodyBytes += chunk.length;
        done(null, chunk);
    }

    // Quem escreve a resposta libera o corpo em qualquer desfecho, inclusive depois de lido: só um corpo que nem
    // chegou a ser aberto é um corpo abandonado (o cliente foi embora antes de ele começar).
    private discard(): void {
        if (!this.opened) {
            this.settle(COMPLETION.ABANDONED);
        }
        this.source.discard?.();
    }

    private completionOf(counter: Readable): Completion {
        if (counter.readableEnded) {
            return COMPLETION.COMPLETE;
        }
        return this.sourceFailed ? COMPLETION.INTERRUPTED : COMPLETION.ABANDONED;
    }

    private settle(completion: Completion): void {
        if (this.settled) {
            return;
        }
        this.settled = true;
        this.onEnd({ completion, bodyBytes: this.bodyBytes });
    }
}
