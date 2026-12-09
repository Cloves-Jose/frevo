import type { Clock } from "../shared/clock.js";

export interface DeadlineSettings {
    timeoutMs: number;
    clock: Clock;
}

const NOT_WAITING = 0;

// O prazo para uma requisição chegar inteira, desde o primeiro byte dela: barra quem envia devagar de propósito
// (slowloris). Também diz quanto a requisição já esperou, para o registro de uma recusa.
export class RequestDeadline {
    private timer: NodeJS.Timeout | undefined;
    private startedMs = NOT_WAITING;

    constructor(private readonly settings: DeadlineSettings) {}

    // Só é iniciado, nunca renovado, a cada pedaço: renovar deixaria um cliente lento adiá-lo para sempre.
    startIfStopped(onExpire: () => void): void {
        if (this.isRunning()) {
            return;
        }
        this.startedMs = this.settings.clock();
        this.timer = setTimeout(onExpire, this.settings.timeoutMs);
    }

    stop(): void {
        clearTimeout(this.timer);
        this.timer = undefined;
    }

    waitedMs(): number {
        return this.isRunning() ? this.settings.clock() - this.startedMs : NOT_WAITING;
    }

    private isRunning(): boolean {
        return this.timer !== undefined;
    }
}
