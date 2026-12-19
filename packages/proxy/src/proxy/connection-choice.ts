import { CONNECTION_USE } from "@frevo/events";
import { IDEMPOTENT_METHODS } from "../http/constants.js";
import { MONOTONIC_CLOCK } from "../shared/clock.js";
import { exchangeOver, type BackendCall, type BackendRequest, type ExchangeResult, type ExchangeSettings } from "./backend-exchange.js";
import { PersistentConnection } from "./persistent-connection.js";

type NewConnectionCall = Omit<BackendCall, "connection">;

// Pela conexão parada usada por último, se houver e a requisição puder ser repetida; senão, por uma nova. Se a reaproveitada
// já não servia, a requisição vai de novo ao mesmo backend, por uma nova, uma vez só.
export async function exchangeWithBackend(settings: ExchangeSettings, request: BackendRequest): Promise<ExchangeResult> {
    const startedMs = MONOTONIC_CLOCK();
    const connection = isSafeToRepeat(request) ? settings.connections.take(settings.backend) : undefined;
    if (connection === undefined) {
        return exchangeOverNewConnection({ request, use: CONNECTION_USE.NEW, startedMs }, settings);
    }
    const exchange = await exchangeOver({ request, connection, use: CONNECTION_USE.REUSED, startedMs }, settings);
    return isStale(exchange) ? exchangeOverNewConnection({ request, use: CONNECTION_USE.REPLACED, startedMs }, settings) : exchange;
}

function exchangeOverNewConnection(call: NewConnectionCall, settings: ExchangeSettings): Promise<ExchangeResult> {
    return exchangeOver({ ...call, connection: new PersistentConnection(settings.backend) }, settings);
}

// RFC 9110 §9.2.2: um proxy não repete sozinho uma requisição que não é idempotente. Um POST sai sempre por uma conexão
// nova, e assim nunca se fica sem saber se ele foi processado por causa de uma conexão que o backend estava fechando.
function isSafeToRepeat({ method, upgradesToWebSocket }: BackendRequest): boolean {
    return IDEMPOTENT_METHODS.has(method) && !upgradesToWebSocket;
}

function isStale(exchange: ExchangeResult): boolean {
    return !exchange.ok && exchange.error.stale;
}
