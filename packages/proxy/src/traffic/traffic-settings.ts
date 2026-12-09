import type { ExchangeEvent, ResponseOrigin } from "@frevo/events";
import { MONOTONIC_CLOCK, SYSTEM_WALL_CLOCK, type Clock, type WallClock } from "../shared/clock.js";

// Quem recebe os eventos de tráfego. Precisa ser rápido: ele é chamado no caminho da requisição.
export interface TrafficRecorder {
    record(event: ExchangeEvent): void;
}

// Cada evento vai a todos, na ordem dada: ao dashboard, por exemplo, que os guarda, e às métricas, que os contam.
export function recordToAll(recorders: readonly TrafficRecorder[]): TrafficRecorder {
    return { record: (event) => recorders.forEach((recorder) => recorder.record(event)) };
}

export interface TrafficSettings {
    recorder: TrafficRecorder;
    // Quem produz a resposta quando o handler não diz: as rotas da aplicação, ou o próprio proxy numa falha dele.
    origin: ResponseOrigin;
    clock: Clock;
    wallClock: WallClock;
}

export function trafficSettingsFor(recorder: TrafficRecorder, origin: ResponseOrigin): TrafficSettings {
    return { recorder, origin, clock: MONOTONIC_CLOCK, wallClock: SYSTEM_WALL_CLOCK };
}
