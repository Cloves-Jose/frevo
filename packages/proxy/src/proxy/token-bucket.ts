import { performance } from "node:perf_hooks";
import { fail, succeed, type Result } from "../shared/result.js";

const ONE_TOKEN = 1;
export const MS_PER_SECOND = 1_000;

// Milissegundos de um relógio que só anda para frente. O relógio de parede (Date.now) pode voltar num ajuste do NTP,
// o que criaria fichas do nada ou travaria o balde até ele alcançar o horário antigo.
export type Clock = () => number;

export const MONOTONIC_CLOCK: Clock = () => performance.now();

export interface RateLimit {
    // Quantas requisições cabem numa rajada: o balde começa cheio, com essa quantidade de fichas.
    capacity: number;
    // A taxa que o limite garante a longo prazo.
    refillPerSecond: number;
}

// Sucesso é a ficha gasta; a falha diz quantos milissegundos faltam para a próxima.
export type TakeResult = Result<void, number>;

// Cada requisição gasta uma ficha, e o balde ganha fichas a uma taxa fixa até encher. A reposição é calculada a cada
// uso, pelo tempo que passou desde o último: um balde parado não custa nada, nem um timer.
export class TokenBucket {
    private tokens: number;
    private updatedAt: number;

    constructor(
        private readonly limit: RateLimit,
        private readonly clock: Clock,
    ) {
        this.tokens = limit.capacity;
        this.updatedAt = clock();
    }

    take(): TakeResult {
        const now = this.clock();
        const available = this.countTokensAt(now);
        if (available < ONE_TOKEN) {
            return fail(this.msUntilNextToken(available));
        }

        this.spendToken(available, now);
        return succeed(undefined);
    }

    // Um balde cheio é igual a um balde novo: quem o guarda pode esquecê-lo sem mudar nada para o cliente.
    isFull(): boolean {
        return this.countTokensAt(this.clock()) >= this.limit.capacity;
    }

    private countTokensAt(now: number): number {
        const refilled = ((now - this.updatedAt) / MS_PER_SECOND) * this.limit.refillPerSecond;
        return Math.min(this.limit.capacity, this.tokens + refilled);
    }

    private spendToken(available: number, now: number): void {
        this.tokens = available - ONE_TOKEN;
        this.updatedAt = now;
    }

    private msUntilNextToken(available: number): number {
        return ((ONE_TOKEN - available) / this.limit.refillPerSecond) * MS_PER_SECOND;
    }
}
