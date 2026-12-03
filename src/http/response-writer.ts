import type { Writable } from "node:stream";
import { isInMemoryBody, serializeHead, type HeadOptions, type HttpResponse, type ResponseBody, type StreamedBody } from "./response.js";

const EMPTY_LENGTH = 0;

export interface WriteOptions extends HeadOptions {
    includeBody: boolean;
}

// Um por conexão: guarda o socket, e cada resposta só precisa dizer o que escrever e como.
export class ResponseWriter {
    constructor(private readonly socket: Writable) {}

    async writeResponse(response: HttpResponse, options: WriteOptions): Promise<void> {
        await this.write(serializeHead(response, options));
        if (options.includeBody) {
            await this.writeBody(response.body);
        }
        if (!options.keepAlive) {
            this.socket.end();
        }
    }

    private async writeBody(body: ResponseBody): Promise<void> {
        if (isInMemoryBody(body)) {
            return this.write(body);
        }
        await this.streamBody(body);
    }

    // O arquivo é lido em pedaços, e cada pedaço só é pedido depois que o anterior coube no socket:
    // a memória usada fica limitada ao tamanho de um pedaço, seja qual for o tamanho do arquivo.
    private async streamBody(body: StreamedBody): Promise<void> {
        if (body.length === EMPTY_LENGTH) {
            return;
        }

        let sentBytes = 0;
        for await (const chunk of body.open() as AsyncIterable<Buffer>) {
            await this.write(chunk);
            sentBytes += chunk.length;
        }
        // Se o arquivo encolheu depois de medido, o cliente ficaria esperando os bytes que faltam do Content-Length.
        if (sentBytes !== body.length) {
            throw new Error(`Corpo com ${sentBytes} bytes, mas o Content-Length anunciou ${body.length}`);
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
