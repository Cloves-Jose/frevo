import type { Writable } from "node:stream";
import { serializeHead, type HttpResponse, type ResponseBody, type StreamedBody } from "./response.js";

const EMPTY_LENGTH = 0;

export interface WriteOptions {
    keepAlive: boolean;
    includeBody: boolean;
}

export async function writeResponse(socket: Writable, response: HttpResponse, options: WriteOptions): Promise<void> {
    await write(socket, serializeHead(response, options.keepAlive));
    if (options.includeBody) {
        await writeBody(socket, response.body);
    }
    if (!options.keepAlive) {
        socket.end();
    }
}

async function writeBody(socket: Writable, body: ResponseBody): Promise<void> {
    if (typeof body === "string" || Buffer.isBuffer(body)) {
        await write(socket, body);
        return;
    }
    await streamBody(socket, body);
}

// O arquivo é lido em pedaços, e cada pedaço só é pedido depois que o anterior coube no socket:
// a memória usada fica limitada ao tamanho de um pedaço, seja qual for o tamanho do arquivo.
async function streamBody(socket: Writable, body: StreamedBody): Promise<void> {
    if (body.length === EMPTY_LENGTH) {
        return;
    }

    let sentBytes = 0;
    for await (const chunk of body.open() as AsyncIterable<Buffer>) {
        await write(socket, chunk);
        sentBytes += chunk.length;
    }
    // Se o arquivo encolheu depois de medido, o cliente ficaria esperando os bytes que faltam do Content-Length.
    if (sentBytes !== body.length) {
        throw new Error(`Corpo com ${sentBytes} bytes, mas o Content-Length anunciou ${body.length}`);
    }
}

// write devolve false quando o buffer de envio passa do limite (highWaterMark): é o sinal para esperar
// o "drain", que só vem quando o kernel conseguiu entregar os bytes ao TCP.
function write(socket: Writable, data: string | Buffer): Promise<void> {
    if (socket.write(data)) {
        return Promise.resolve();
    }
    return waitForDrain(socket);
}

function waitForDrain(socket: Writable): Promise<void> {
    return new Promise((resolve, reject) => {
        const onDrain = (): void => {
            socket.off("close", onClose);
            resolve();
        };
        const onClose = (): void => {
            socket.off("drain", onDrain);
            reject(new Error("A conexão foi fechada antes de o corpo terminar de ser enviado"));
        };
        socket.once("drain", onDrain);
        socket.once("close", onClose);
    });
}
