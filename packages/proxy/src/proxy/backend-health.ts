import type { ProxyErrorType } from "@frevo/events";
import { LF } from "../http/constants.js";
import { SYSTEM_WALL_CLOCK, type WallClock } from "../shared/clock.js";
import { DEFAULT_LOGGER, type Logger } from "../shared/logger.js";
import { optionalField } from "../shared/optional-field.js";
import { serializeAuthority, type BackendAddress, type BackendList } from "./backend-address.js";

const NO_BACKEND_AVAILABLE = "Nenhum backend está disponível para atender a requisição:";
const LIST_ITEM_MARKER = "- ";

// Por que um backend saiu do rodízio: a frase do log e do 503, e o tipo de erro da RFC 9209, para o painel.
export interface BackendOutage {
    message: string;
    error: ProxyErrorType;
}

// Como um backend está, e desde quando. Sem o motivo da queda, ele está de pé.
export interface BackendCondition {
    since: Date;
    outage?: BackendOutage;
}

// Avisado a cada vez que um backend cai ou volta, e não a cada falha de um backend que já estava fora.
export type TransitionListener = (backend: BackendAddress) => void;

// O horário de cada transição, e onde escrevê-la.
export interface HealthEnvironment {
    wallClock: WallClock;
    logger: Logger;
}

export const DEFAULT_HEALTH_ENVIRONMENT: HealthEnvironment = { wallClock: SYSTEM_WALL_CLOCK, logger: DEFAULT_LOGGER };

// O que o proxy sabe de cada backend: de pé, e recebendo a sua vez no rodízio, ou fora, com o motivo.
// Todos começam de pé: a primeira requisição ou a primeira sonda é que descobre um backend fora do ar.
export class BackendHealth {
    private readonly outages = new Map<BackendAddress, BackendOutage>();
    private readonly changedAt = new Map<BackendAddress, Date>();
    private readonly listeners = new Set<TransitionListener>();
    private readonly startedAt: Date;

    constructor(
        private readonly backends: BackendList,
        private readonly environment: HealthEnvironment = DEFAULT_HEALTH_ENVIRONMENT,
    ) {
        this.startedAt = environment.wallClock();
    }

    listAll(): BackendList {
        return this.backends;
    }

    // Na ordem da linha de comando, para que o rodízio entre os que restam continue previsível.
    listAvailable(): BackendAddress[] {
        return this.backends.filter((backend) => this.isAvailable(backend));
    }

    describe(backend: BackendAddress): BackendCondition {
        return { since: this.changedAt.get(backend) ?? this.startedAt, ...optionalField("outage", this.outages.get(backend)) };
    }

    watchTransitions(listener: TransitionListener): void {
        this.listeners.add(listener);
    }

    // Só a mudança de estado vai para o log: um backend que continua fora não repete o aviso a cada sonda.
    markDown(backend: BackendAddress, outage: BackendOutage): void {
        const leaving = this.isAvailable(backend);
        this.outages.set(backend, outage);
        if (leaving) {
            this.announceDown(backend, outage);
        }
    }

    markUp(backend: BackendAddress): void {
        if (this.outages.delete(backend)) {
            this.announceUp(backend);
        }
    }

    // Para a resposta 503: por que cada backend está fora, com as mesmas dicas dos erros de conexão.
    describeOutage(): string {
        const reasons = [...this.outages.values()].map(({ message }) => LIST_ITEM_MARKER + message);
        return [NO_BACKEND_AVAILABLE, ...reasons].join(LF);
    }

    private isAvailable(backend: BackendAddress): boolean {
        return !this.outages.has(backend);
    }

    private announceDown(backend: BackendAddress, outage: BackendOutage): void {
        this.environment.logger.warn(`Fora do rodízio. ${outage.message}`, { backend: serializeAuthority(backend), error: outage.error });
        this.recordTransition(backend);
    }

    private announceUp(backend: BackendAddress): void {
        const authority = serializeAuthority(backend);
        this.environment.logger.info(`O backend em ${authority} voltou ao rodízio`, { backend: authority });
        this.recordTransition(backend);
    }

    // O estado já mudou quando o ouvinte é avisado: quem pergunta pelo backend recebe o estado novo.
    private recordTransition(backend: BackendAddress): void {
        this.changedAt.set(backend, this.environment.wallClock());
        this.listeners.forEach((listener) => listener(backend));
    }
}
