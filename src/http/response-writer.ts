import type { Writable } from "node:stream";
import { HEAD_ENCODING } from "./constants.js";
import { serializeHead, type HttpResponse } from "./response.js";
import { chooseBodyFraming, type BodyFraming, type FramingOptions } from "./response-framing.js";

export interface WriteOptions extends FramingOptions {
    keepAlive: boolean;
    includeBody: boolean;
}

// Um por conexão: guarda o socket, e cada resposta só precisa dizer o que escrever e como.
export class ResponseWriter {
    constructor(private readonly socket: Writable) {}

    async writeResponse(response: HttpResponse, options: WriteOptions): Promise<void> {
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
                reject(new Error("A conexão foi fechada antes de o corpo terminar de ser enviado"));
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
