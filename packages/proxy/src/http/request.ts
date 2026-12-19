import { expectsContinue } from "./expectation.js";
import { invalid, isComplete, PARSE_STATUS, type CompletePart, type IncompleteResult, type InvalidResult } from "./parse-result.js";
import type { BodyReader } from "./message-body.js";
import { chooseBodyReader } from "./request-body.js";
import { readHead, type RequestHead } from "./request-head.js";

export interface HttpRequest extends RequestHead {
    body: Buffer;
}

interface CompleteRequest {
    kind: typeof PARSE_STATUS.COMPLETE;
    request: HttpRequest;
    consumedBytes: number;
}

export type ParseResult = CompleteRequest | IncompleteResult | InvalidResult;

// A cabeça já lida, e o leitor do corpo que ela escolheu.
interface BodyInProgress {
    head: CompletePart<RequestHead>;
    readBody: BodyReader;
}

// Lê uma requisição só, conforme ela chega: cada chamada recebe todos os bytes dela até ali, e continua de onde a
// anterior parou.
export class RequestReader {
    private body: BodyInProgress | undefined;
    private receivedBytes = 0;

    constructor(private readonly maxBodyBytes: number) {}

    read(received: Buffer): ParseResult {
        this.receivedBytes = received.length;
        return this.body === undefined ? this.readFromHead(received) : readWithBody(this.body, received);
    }

    // RFC 9110 §10.1.1: com algum byte do corpo já recebido, o cliente não está esperando o 100.
    isWaitedForContinue(): boolean {
        return this.body !== undefined && this.receivedBytes === this.body.head.size && expectsContinue(this.body.head.value);
    }

    private readFromHead(received: Buffer): ParseResult {
        const head = readHead(received);
        if (!isComplete(head)) {
            return head;
        }

        const readBody = chooseBodyReader(head.value, this.maxBodyBytes);
        if (!readBody.ok) {
            return invalid(readBody.error);
        }

        this.body = { head, readBody: readBody.value };
        return readWithBody(this.body, received);
    }
}

function readWithBody({ head, readBody }: BodyInProgress, received: Buffer): ParseResult {
    const body = readBody(received.subarray(head.size));
    return isComplete(body) ? completeRequest(head, body) : body;
}

function completeRequest(head: CompletePart<RequestHead>, body: CompletePart<Buffer>): CompleteRequest {
    const request = { ...head.value, body: body.value };
    return { kind: PARSE_STATUS.COMPLETE, request, consumedBytes: head.size + body.size };
}
