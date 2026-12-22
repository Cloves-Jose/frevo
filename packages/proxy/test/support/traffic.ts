import { EXCHANGE_PHASE, RESPONSE_ORIGIN, type ExchangeEvent, type ExchangePhase, type ResponseOrigin } from "@frevo/events";
import { createExchangeIds, type TrafficRecorder, type TrafficSettings } from "../../src/traffic/traffic-settings.js";
import type { Logger } from "../../src/shared/logger.js";
import { RequestArchive } from "../../src/traffic/request-archive.js";
import { TEST_LOCALE } from "./language.js";
import { LogBook } from "./log-book.js";
import { ManualClock } from "./manual-clock.js";

// Um horário fixo, para comparar o startedAt.
export const STARTED_AT = new Date("2026-12-09T14:03:12.481Z");

// Guarda os eventos na ordem em que chegam, para o teste conferir.
export class TrafficLog implements TrafficRecorder {
  readonly events: ExchangeEvent[] = [];

  record(event: ExchangeEvent): void {
    this.events.push(event);
  }

  started(): ExchangeEvent {
    return this.lastOf(EXCHANGE_PHASE.STARTED);
  }

  finished(): ExchangeEvent {
    return this.lastOf(EXCHANGE_PHASE.FINISHED);
  }

  phases(): ExchangePhase[] {
    return this.events.map((event) => event.phase);
  }

  private lastOf(phase: ExchangePhase): ExchangeEvent {
    const event = this.events.findLast((candidate) => candidate.phase === phase);
    if (event === undefined) {
      throw new Error(`Nenhum evento ${phase} registrado`);
    }
    return event;
  }
}

// Quem produz a resposta quando o handler não diz, o relógio das durações e o log das falhas.
export interface RecordingOptions {
  origin?: ResponseOrigin;
  clock?: ManualClock;
  logger?: Logger;
  archive?: RequestArchive;
}

export function settingsRecordingTo(log: TrafficRecorder, options: RecordingOptions = {}): TrafficSettings {
  const { origin = RESPONSE_ORIGIN.APPLICATION, clock = new ManualClock(), logger = new LogBook(), archive = new RequestArchive() } = options;
  return { recorder: log, logger, locale: TEST_LOCALE, archive, nextId: createExchangeIds(), origin, clock: clock.read, wallClock: () => STARTED_AT };
}
