import { isNonEmpty } from "../shared/non-empty-array.js";
import { fail, succeed, type Result } from "../shared/result.js";
import type { BackendAddress, BackendList } from "./backend-address.js";
import type { BackendHealth } from "./backend-health.js";

// Um backend emprestado a uma requisição. Quem o pega o devolve ao terminar, qualquer que seja o desfecho:
// uma estratégia que conta as requisições em andamento depende disso.
export interface BackendLease {
    backend: BackendAddress;
    release: () => void;
}

// Escolhido uma vez, na partida: a cada requisição, o handler só pede um backend.
export interface LoadBalancer {
    // Consome a vez: duas chamadas seguidas podem emprestar backends diferentes. Sem nenhum backend de pé, a
    // falha explica por que cada um está fora.
    acquire(): Result<BackendLease, string>;
    // Quantas requisições estão com o backend agora: emprestado, e ainda não devolvido. Vale para toda estratégia.
    countInFlight(backend: BackendAddress): number;
}

// A escolha da estratégia acontece só aqui: quem pede um backend não sabe qual delas o emprestou.
const BALANCING_STRATEGIES = {
    "round-robin": (health: BackendHealth): LoadBalancer => new RoundRobin(health),
    "least-connections": (health: BackendHealth): LoadBalancer => new LeastConnections(health),
};
const IDLE = 0;
const ONE_MORE = 1;
const ONE_LESS = -1;

export type BalancingStrategy = keyof typeof BALANCING_STRATEGIES;

// O rodízio é o mais fácil de prever: olhando os logs, dá para saber qual backend recebeu cada requisição.
export const DEFAULT_BALANCING_STRATEGY: BalancingStrategy = "round-robin";

export function parseBalancingStrategy(name: string): Result<BalancingStrategy, string> {
    return isBalancingStrategy(name) ? succeed(name) : fail(describeUnknownStrategy(name));
}

// O balanceador só empresta os backends que a saúde diz estarem de pé.
export function createLoadBalancer(strategy: BalancingStrategy, health: BackendHealth): LoadBalancer {
    return BALANCING_STRATEGIES[strategy](health);
}

function isBalancingStrategy(name: string): name is BalancingStrategy {
    return Object.hasOwn(BALANCING_STRATEGIES, name);
}

function describeUnknownStrategy(name: string): string {
    return `Estratégia de balanceamento desconhecida: "${name}". Use ${Object.keys(BALANCING_STRATEGIES).join(" ou ")}`;
}

// O que as estratégias têm em comum: emprestam um backend de pé, na ordem de vez, e contam os empréstimos em
// andamento. Cada uma só decide qual backend da ordem emprestar.
abstract class LendingBalancer implements LoadBalancer {
    protected readonly inFlight = new InFlightRequests();
    private readonly rotation: Rotation;

    constructor(health: BackendHealth) {
        this.rotation = new Rotation(health);
    }

    acquire(): Result<BackendLease, string> {
        const order = this.rotation.takeTurn();
        return order.ok ? succeed(this.inFlight.lend(this.choose(order.value))) : order;
    }

    countInFlight(backend: BackendAddress): number {
        return this.inFlight.countOf(backend);
    }

    protected abstract choose(order: BackendList): BackendAddress;
}

// Cada backend recebe uma requisição, em rodízio. Com um backend só, é sempre ele.
class RoundRobin extends LendingBalancer {
    protected choose(order: BackendList): BackendAddress {
        return order[0];
    }
}

// O backend com menos requisições em andamento (com uma conexão por requisição, são as conexões abertas com ele).
// No empate, vale a ordem de vez: requisições uma de cada vez, o comum em desenvolvimento, deixam todos os backends
// com zero, e sem o desempate iriam sempre para o primeiro.
class LeastConnections extends LendingBalancer {
    // O "menor que" estrito mantém, no empate, o backend que vem antes na ordem de vez.
    protected choose(order: BackendList): BackendAddress {
        return order.reduce((leastBusy, candidate) => (this.countInFlight(candidate) < this.countInFlight(leastBusy) ? candidate : leastBusy));
    }
}

// Requisições em andamento por backend: um empréstimo conta até ser devolvido. Inclui streams e WebSockets abertos,
// que só devolvem o backend quando terminam.
class InFlightRequests {
    private readonly counts = new Map<BackendAddress, number>();

    lend(backend: BackendAddress): BackendLease {
        this.change(backend, ONE_MORE);
        return { backend, release: releaseOnce(() => this.change(backend, ONE_LESS)) };
    }

    countOf(backend: BackendAddress): number {
        return this.counts.get(backend) ?? IDLE;
    }

    private change(backend: BackendAddress, difference: number): void {
        this.counts.set(backend, this.countOf(backend) + difference);
    }
}

// Devolver o mesmo empréstimo duas vezes baixaria o contador de outra requisição ainda em andamento.
function releaseOnce(release: () => void): () => void {
    let released = false;
    return () => {
        if (released) {
            return;
        }
        released = true;
        release();
    };
}

// A ordem de vez entre os backends de pé: a cada chamada, ela começa um backend adiante. Contar a vez sobre os de
// pé, e não sobre a lista inteira, mantém o rodízio justo: a vez de um backend fora não cai sempre no seguinte.
class Rotation {
    private turn = 0;

    constructor(private readonly health: BackendHealth) {}

    takeTurn(): Result<BackendList, string> {
        const available = this.health.listAvailable();
        return isNonEmpty(available) ? succeed(this.rotateFromTurn(available)) : fail(this.health.describeOutage());
    }

    private rotateFromTurn(available: BackendList): BackendList {
        const start = this.turn % available.length;
        this.turn = start + 1;
        return rotate(available, start);
    }
}

// A rotação mantém o tamanho da lista; o isNonEmpty só prova isso ao TypeScript.
function rotate(backends: BackendList, start: number): BackendList {
    const order = [...backends.slice(start), ...backends.slice(0, start)];
    return isNonEmpty(order) ? order : backends;
}