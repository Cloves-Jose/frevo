import type { Writable } from "node:stream";
import { LocalizedError } from "../shared/localized-text.js";
import { HEAD_ENCODING, METHOD } from "./constants.js";
import { shouldKeepAlive } from "./keep-alive.js";
import { HTTP_MESSAGES } from "./messages.js";
import type { HttpRequest } from "./request.js";
import {
    discardBody,
    discardResponse,
    serializeHead,
    serializeInterimResponse,
    serializeSwitchHead,
    type HeadOptions,
    type HttpResponse,
    type InterimResponse,
    type ProtocolSwitch,
} from "./response.js";
import { acceptsChunkedResponse, chooseBodyFraming, type BodyFraming, type FramingOptions } from "./response-framing.js";

export interface WriteOptions extends FramingOptions {
    keepAlive: boolean;
    includeBody: boolean;
}

// A resposta a uma requisição que a conexão recusou: depois dela, não há fronteira confiável para a próxima.
export const CLOSE_AFTER_RESPONSE: WriteOptions = { keepAlive: false, includeBody: true, acceptsChunked: false };

// RFC 9110 §9.3.2: HEAD recebe a mesma resposta que o GET, mas sem o corpo.
export function chooseWriteOptions(request: HttpRequest): WriteOptions {
    return {
        keepAlive: shouldKeepAlive(request),
        includeBody: request.method !== METHOD.HEAD,
        acceptsChunked: acceptsChunkedResponse(request),
    };
}

// A cabeça que o writer vai escrever, decidida num lugar só: o registro do tráfego a descreve sem escrevê-la.
export interface PlannedHead {
    framing: BodyFraming;
    head: HeadOptions;
}

export function planHead(response: HttpResponse, options: WriteOptions): PlannedHead {
    const framing = chooseBodyFraming(response, options);
    return { framing, head: { keepAlive: canKeepConnection(options, framing), framingFields: framing.fields } };
}

// A conexão com o cliente fechou antes do fim do corpo: ele foi embora, ou parou de ler e foi desconectado.
export class ClientClosedError extends LocalizedError {
    constructor() {
        super(HTTP_MESSAGES.closedBeforeBodyEnd);
    }
}

// Um por conexão: guarda o socket, e cada resposta só precisa dizer o que escrever e como.
export class ResponseWriter {
    constructor(private readonly socket: Writable) {}

    // O corpo é liberado em qualquer desfecho: enviado, omitido (HEAD, 204, 304) ou interrompido por uma falha.
    async writeResponse(response: HttpResponse, options: WriteOptions): Promise<void> {
        try {
            await this.writeDiscardingOnClose(response, options);
        } finally {
            discardBody(response.body);
        }
    }

    // Não espera o envio, porque a resposta final vem depois de qualquer jeito. Para um cliente que não está lendo, ela é
    // dispensada: um backend que envia muitas encheria a memória.
    writeInterimResponse(response: InterimResponse): void {
        if (this.socket.writable && !this.socket.writableNeedDrain) {
            this.socket.write(Buffer.from(serializeInterimResponse(response), HEAD_ENCODING));
        }
    }

    // Só a cabeça: depois dela, a conexão é de quem a assume. Se ela não puder ser escrita, a troca não acontece.
    async writeProtocolSwitch(response: ProtocolSwitch): Promise<void> {
        try {
            await this.write(Buffer.from(serializeSwitchHead(response), HEAD_ENCODING));
        } catch (error) {
            discardResponse(response);
            throw error;
        }
    }

    // Um corpo em stream pode passar muito tempo sem bytes novos (eventos de SSE, por exemplo). Se o cliente for
    // embora nesse intervalo, nenhuma escrita falha para avisar: é o fechamento da conexão que encerra a leitura do
    // corpo, e a falha dela interrompe a escrita.
    private async writeDiscardingOnClose(response: HttpResponse, options: WriteOptions): Promise<void> {
        const discard = (): void => discardBody(response.body);
        this.socket.once("close", discard);
        await this.writeMessage(response, options)
            .catch((error: unknown) => this.explainFailure(error))
            .finally(() => this.socket.off("close", discard));
    }

    // Com a conexão já fechada, o erro do corpo interrompido ("Premature close", do Node) não diz o que aconteceu.
    private explainFailure(error: unknown): never {
        throw this.socket.destroyed ? new ClientClosedError() : error;
    }

    private async writeMessage(response: HttpResponse, options: WriteOptions): Promise<void> {
        const { framing, head } = planHead(response, options);

        // Na mesma codificação da leitura: um valor repassado do backend sai com os mesmos bytes com que chegou.
        await this.write(Buffer.from(serializeHead(response, head), HEAD_ENCODING));
        if (options.includeBody) {
            await framing.writeBody((data) => this.write(data));
        }
        if (!head.keepAlive) {
            this.socket.end();
        }
    }

    // write devolve false quando o buffer de envio passa do limite (highWaterMark): é o sinal para esperar
    // o "drain", que só vem quando o kernel conseguiu entregar os bytes ao TCP.
    private write(data: string | Buffer): Promise<void> {
        if (this.socket.write(data)) {
            return Promise.resolve();
        }
        return this.waitForDrain();
    }

    private waitForDrain(): Promise<void> {
        return new Promise((resolve, reject) => {
            const onDrain = (): void => {
                this.socket.off("close", onClose);
                resolve();
            };
            const onClose = (): void => {
                this.socket.off("drain", onDrain);
                reject(new ClientClosedError());
            };
            this.socket.once("drain", onDrain);
            this.socket.once("close", onClose);
        });
    }
}

// Um corpo delimitado pelo fechamento obriga a encerrar a conexão, mesmo que o cliente tenha pedido keep-alive.
function canKeepConnection(options: WriteOptions, framing: BodyFraming): boolean {
    return options.keepAlive && !framing.closesConnection;
}
