import type { Writable } from "node:stream";
import { HEAD_ENCODING } from "./constants.js";
import {
    discardBody,
    discardResponse,
    serializeHead,
    serializeSwitchHead,
    type HttpResponse,
    type ProtocolSwitch,
} from "./response.js";
import { chooseBodyFraming, type BodyFraming, type FramingOptions } from "./response-framing.js";

const CLOSED_BEFORE_BODY_END = "A conexão foi fechada antes de o corpo terminar de ser enviado";

export interface WriteOptions extends FramingOptions {
    keepAlive: boolean;
    includeBody: boolean;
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
        throw this.socket.destroyed ? new Error(CLOSED_BEFORE_BODY_END) : error;
    }

    private async writeMessage(response: HttpResponse, options: WriteOptions): Promise<void> {
        const framing = chooseBodyFraming(response, options);
        const keepAlive = canKeepConnection(options, framing);

        // Na mesma codificação da leitura: um valor repassado do backend sai com os mesmos bytes com que chegou.
        await this.write(Buffer.from(serializeHead(response, { keepAlive, framingFields: framing.fields }), HEAD_ENCODING));
        if (options.includeBody) {
            await framing.writeBody((data) => this.write(data));
        }
        if (!keepAlive) {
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
                reject(new Error(CLOSED_BEFORE_BODY_END));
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
