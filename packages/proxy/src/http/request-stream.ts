import { isComplete } from "./parse-result.js";
import { parseRequest, type ParseResult } from "./request.js";

const EMPTY_BUFFER = Buffer.alloc(0);

export class RequestStream {
    private pending: Buffer = EMPTY_BUFFER;

    append(chunk: Buffer): void {
        this.pending = Buffer.concat([this.pending, chunk]);
    }

    next(): ParseResult {
        const result = parseRequest(this.pending);
        if (isComplete(result)) {
            this.pending = this.pending.subarray(result.consumedBytes);
        }

        return result;
    }

    // Entrega e esvazia os bytes que chegaram depois da última requisição lida: depois de uma troca de protocolo
    // (101), eles já são do novo protocolo, e quem assume a conexão precisa deles; numa recusa, são o que chegou da
    // requisição recusada.
    takePendingBytes(): Buffer {
        const pending = this.pending;
        this.pending = EMPTY_BUFFER;
        return pending;
    }

    hasPendingBytes(): boolean {
        return this.pending.length > 0;
    }
}
