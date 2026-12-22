import type { ExchangeEvent, Locale, ResponseOrigin } from "@frevo/events";
import { MONOTONIC_CLOCK, SYSTEM_WALL_CLOCK, type Clock, type WallClock } from "../shared/clock.js";
import { describeError, type Logger } from "../shared/logger.js";
import { TRAFFIC_MESSAGES } from "./messages.js";
import type { RequestArchive } from "./request-archive.js";

// Quem recebe os eventos de tráfego. Precisa ser rápido: ele é chamado no caminho da requisição.
export interface TrafficRecorder {
    record(event: ExchangeEvent): void;
}

// Cada evento vai a todos, na ordem dada: ao dashboard, por exemplo, que os guarda, e às métricas, que os contam.
export function recordToAll(recorders: readonly TrafficRecorder[]): TrafficRecorder {
    return { record: (event) => recorders.forEach((recorder) => recorder.record(event)) };
}

// Para onde vai o tráfego: os eventos, ao receptor, e as falhas do próprio registro, ao log.
export interface TrafficOutput {
    recorder: TrafficRecorder;
    logger: Logger;
    // O da resposta a uma falha do handler.
    locale: Locale;
    // Onde as requisições ficam guardadas para o painel pedir que sejam repetidas.
    archive: RequestArchive;
}

// Registrar nunca falha a requisição: um receptor com defeito fica no log, e a troca segue.
export function recordSafely({ recorder, logger }: Pick<TrafficOutput, "recorder" | "logger">, event: ExchangeEvent): void {
    try {
        recorder.record(event);
    } catch (error) {
        logger.error(TRAFFIC_MESSAGES.recordingFailed, { requestId: event.requestId, ...describeError(error) });
    }
}

// Os ids das trocas de um servidor, na ordem em que chegam: compartilhados pelas respostas dos handlers e pelas
// recusas da conexão, que não podem repetir um id (no painel, uma troca substituiria a outra).
export type ExchangeIds = () => string;

export function createExchangeIds(): ExchangeIds {
    let last = 0;
    return () => String(++last);
}

export interface TrafficSettings extends TrafficOutput {
    nextId: ExchangeIds;
    // Quem produz a resposta quando o handler não diz: as rotas da aplicação, ou o próprio proxy numa falha dele.
    origin: ResponseOrigin;
    clock: Clock;
    wallClock: WallClock;
}

export function trafficSettingsFor(output: TrafficOutput, origin: ResponseOrigin): TrafficSettings {
    return { ...output, nextId: createExchangeIds(), origin, clock: MONOTONIC_CLOCK, wallClock: SYSTEM_WALL_CLOCK };
}
