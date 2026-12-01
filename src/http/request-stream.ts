import { PARSE_STATUS, parseRequest, type ParseResult } from "./request.js";

const EMPTY_BUFFER = Buffer.alloc(0);

export class RequestStream {
    private pending: Buffer = EMPTY_BUFFER;

    append(chunk: Buffer): void {
        this.pending = Buffer.concat([this.pending, chunk]);
    }

    next(): ParseResult {
        const result = parseRequest(this.pending);
        if (result.kind === PARSE_STATUS.COMPLETE) {
            this.pending = this.pending.subarray(result.consumedBytes);
        }

        return result;
    }

    hasPendingBytes(): boolean {
        return this.pending.length > 0;
    }
}
