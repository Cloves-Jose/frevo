import { MAX_BODY_BYTES } from "./limits.js";
import { isComplete, PARSE_STATUS, type CompletePart, type IncompleteResult, type InvalidResult } from "./parse-result.js";
import { readBody } from "./request-body.js";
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

export function parseRequest(buffer: Buffer, maxBodyBytes = MAX_BODY_BYTES): ParseResult {
    const head = readHead(buffer);
    if (!isComplete(head)) {
        return head;
    }

    const body = readBody(head.value, buffer.subarray(head.size), maxBodyBytes);
    if (!isComplete(body)) {
        return body;
    }

    return completeRequest(head, body);
}

function completeRequest(head: CompletePart<RequestHead>, body: CompletePart<Buffer>): CompleteRequest {
    const request = { ...head.value, body: body.value };
    return { kind: PARSE_STATUS.COMPLETE, request, consumedBytes: head.size + body.size };
}
