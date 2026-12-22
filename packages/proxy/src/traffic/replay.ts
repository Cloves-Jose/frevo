import { HEADER } from "../http/constants.js";
import type { ConnectionInfo, RequestHandler } from "../http/handler.js";
import type { HttpRequest } from "../http/request.js";
import { discardBody, discardResponse, isInMemoryBody, isProtocolSwitch, type HandlerResponse, type ResponseBody } from "../http/response.js";
import { chooseWriteOptions } from "../http/response-writer.js";
import { describeError } from "../shared/logger.js";
import { TRAFFIC_MESSAGES } from "./messages.js";
import { sendsBody } from "./recorded-message.js";
import { traceExchange } from "./traffic-recording.js";
import type { TrafficSettings } from "./traffic-settings.js";

export const REPLAY_RESULT = {
    STARTED: "started",
    // A troca não está guardada: saiu das recentes, ou não podia ser repetida.
    MISSING: "missing",
} as const;

export type ReplayResult = { kind: typeof REPLAY_RESULT.STARTED; id: string } | { kind: typeof REPLAY_RESULT.MISSING };

// Repete uma troca pelo id dela: devolve o id da troca nova, que segue sozinha, sem esperar pela resposta.
export type Replayer = (exchangeId: string) => ReplayResult;

// Quem pede a repetição é o próprio frevo, a pedido do painel: não há uma conexão de cliente por trás.
const REPLAY_CLIENT: ConnectionInfo = { remoteAddress: "127.0.0.1" };

// Recebe o handler sem o registro do tráfego, que a repetição faz por conta própria para marcar de qual troca ela veio.
// Ela passa pelo limite de requisições e pelo chaos como qualquer outra.
export function createReplayer(handle: RequestHandler, settings: TrafficSettings): Replayer {
    return (exchangeId) => {
        const archived = settings.archive.find(exchangeId);
        if (archived === undefined) {
            return { kind: REPLAY_RESULT.MISSING };
        }
        const id = settings.nextId();
        const request = withoutRequestId(archived);
        traceExchange(handle, { id, request, connection: REPLAY_CLIENT, replayOf: exchangeId }, settings).then(
            (response) => consumeResponse(response, request),
            (error: unknown) => settings.logger.error(TRAFFIC_MESSAGES.replayFailed, { exchangeId, ...describeError(error) }),
        );
        return { kind: REPLAY_RESULT.STARTED, id };
    };
}

// A repetição é outra troca, com um X-Request-Id dela: o da original, se veio do cliente, ligaria as duas nos logs.
function withoutRequestId(request: HttpRequest): HttpRequest {
    const headers = new Map(request.headers);
    headers.delete(HEADER.X_REQUEST_ID);
    return { ...request, headers };
}

// Ninguém lê a resposta, mas ela precisa chegar ao fim como chegaria a um cliente: é aí que a troca termina e o backend
// é liberado. Como o writer, só lê o corpo que iria ao cliente, e libera a fonte no fim.
function consumeResponse(response: HandlerResponse, request: HttpRequest): void {
    if (isProtocolSwitch(response) || !sendsBody(response, chooseWriteOptions(request))) {
        return discardResponse(response);
    }
    readToEnd(response.body);
}

function readToEnd(body: ResponseBody): void {
    if (isInMemoryBody(body)) {
        return;
    }
    const stream = body.open();
    // Uma falha no meio do corpo já fica registrada pelo medidor; sem ouvinte, o erro derrubaria o processo.
    stream.on("error", () => undefined);
    stream.once("close", () => discardBody(body));
    stream.resume();
}
