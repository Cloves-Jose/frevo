import type { ExchangeEvent, ResponseOrigin } from "@frevo/events";
import { MONOTONIC_CLOCK, type Clock } from "../shared/clock.js";

// Quem recebe os eventos de tráfego. Precisa ser rápido: ele é chamado no caminho da requisição.
export interface TrafficRecorder {
    record(event: ExchangeEvent): void;
}

// O horário em que a troca começou, para exibir; as durações vêm do relógio monotônico, que não volta no tempo.
export type WallClock = () => Date;

export const SYSTEM_WALL_CLOCK: WallClock = () => new Date();

// Enquanto ninguém consome os eventos (o dashboard chega na próxima parte), o X-Request-Id já funciona.
export const IGNORE_TRAFFIC: TrafficRecorder = { record: () => undefined };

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
