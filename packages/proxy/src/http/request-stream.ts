import { MAX_BODY_BYTES } from "./limits.js";
import { isComplete } from "./parse-result.js";
import { RequestReader, type ParseResult } from "./request.js";

const EMPTY_BUFFER = Buffer.alloc(0);
const GROWTH_FACTOR = 2;

export class RequestStream {
    private pending: Buffer = EMPTY_BUFFER;
    // O espaço livre logo depois dos bytes pendentes, no mesmo bloco de memória.
    private spare: Buffer = EMPTY_BUFFER;

    // A requisição em andamento: guarda o que já leu dela, para não recomeçar a cada pacote.
    private reader: RequestReader;

    constructor(private readonly maxBodyBytes = MAX_BODY_BYTES) {
        this.reader = new RequestReader(maxBodyBytes);
    }

    append(chunk: Buffer): void {
        if (chunk.length > this.spare.length) {
            this.growFor(chunk);
        }
        chunk.copy(this.spare);
        this.pending = Buffer.from(this.pending.buffer, this.pending.byteOffset, this.pending.length + chunk.length);
        this.spare = this.spare.subarray(chunk.length);
    }

    next(): ParseResult {
        const result = this.reader.read(this.pending);
        if (isComplete(result)) {
            this.consume(result.consumedBytes);
        }

        return result;
    }

    // Entrega e esvazia os bytes que chegaram depois da última requisição lida: depois de uma troca de protocolo
    // (101), eles já são do novo protocolo, e quem assume a conexão precisa deles; numa recusa, são o que chegou da
    // requisição recusada.
    takePendingBytes(): Buffer {
        const pending = this.pending;
        this.reader = new RequestReader(this.maxBodyBytes);
        this.release();
        return pending;
    }

    // O cliente enviou a cabeça e só envia o corpo depois de um 100 (Continue).
    isWaitedForContinue(): boolean {
        return this.reader.isWaitedForContinue();
    }

    hasPendingBytes(): boolean {
        return this.pending.length > 0;
    }

    // Dobrar o bloco faz cada byte ser copiado poucas vezes: um bloco justo copiaria um corpo de dezenas de MB inteiro a
    // cada pacote que chega. O bloco antigo não é reaproveitado, porque o corpo de uma requisição já lida aponta para ele.
    private growFor(chunk: Buffer): void {
        const block = Buffer.allocUnsafe((this.pending.length + chunk.length) * GROWTH_FACTOR);
        this.pending.copy(block);
        this.spare = block.subarray(this.pending.length);
        this.pending = block.subarray(0, this.pending.length);
    }

    private consume(size: number): void {
        this.pending = this.pending.subarray(size);
        this.reader = new RequestReader(this.maxBodyBytes);
        if (!this.hasPendingBytes()) {
            this.release();
        }
    }

    // Uma conexão ociosa não segura o bloco do último corpo que recebeu.
    private release(): void {
        this.pending = EMPTY_BUFFER;
        this.spare = EMPTY_BUFFER;
    }
}
