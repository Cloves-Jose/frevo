import { COMPLETION } from "@frevo/events";
import type { HttpRequest } from "../http/request.js";
import { isProtocolSwitch, type HandlerResponse, type HttpResponse } from "../http/response.js";
import { chooseWriteOptions } from "../http/response-writer.js";
import { meterBody, type OutcomeListener } from "./body-meter.js";
import { sendsBody } from "./recorded-message.js";
import { meterTunnel } from "./tunnel-meter.js";

const NO_BODY_BYTES = 0;

// O que o medidor precisa da troca: a requisição (uma resposta a HEAD não envia corpo) e a quem avisar do fim.
export interface MeteredExchange {
    request: HttpRequest;
    onEnd: OutcomeListener;
}

// A troca termina quando o túnel fecha, quando o corpo termina de passar ou, sem corpo a enviar, logo.
export function meterResponse(response: HandlerResponse, { request, onEnd }: MeteredExchange): HandlerResponse {
    if (isProtocolSwitch(response)) {
        return meterTunnel(response, onEnd);
    }
    if (sendsBody(response, chooseWriteOptions(request))) {
        return { ...response, body: meterBody(response.body, onEnd) };
    }
    return reportWithoutBody(response, onEnd);
}

function reportWithoutBody(response: HttpResponse, onEnd: OutcomeListener): HttpResponse {
    onEnd({ completion: COMPLETION.COMPLETE, bodyBytes: NO_BODY_BYTES });
    return response;
}
