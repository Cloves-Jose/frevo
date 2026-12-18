import type { LocalizedText } from "../shared/localized-text.js";
import { isNonEmpty } from "../shared/non-empty-array.js";
import { fail, succeed, type Result } from "../shared/result.js";
import type { BackendAddress, BackendList } from "./backend-address.js";
import type { BackendPool } from "./backend-health.js";
import type { BackendLease, InFlightRequests } from "./in-flight-requests.js";
import { PROXY_MESSAGES } from "./messages.js";

// Escolhido uma vez, na partida: a cada requisição, o handler só pede um backend.
export interface LoadBalancer {
    // Consome a vez: duas chamadas seguidas podem emprestar backends diferentes. Sem nenhum backend de pé, a
    // falha explica por que cada um está fora.
    acquire(): Result<BackendLease, LocalizedText>;
}

// A escolha da estratégia acontece só aqui: quem pede um backend não sabe qual delas o emprestou.
const BALANCING_STRATEGIES = {
    "round-robin": (pool: BackendPool, inFlight: InFlightRequests): LoadBalancer => new RoundRobin(pool, inFlight),
    "least-connections": (pool: BackendPool, inFlight: InFlightRequests): LoadBalancer => new LeastConnections(pool, inFlight),
};

export type BalancingStrategy = keyof typeof BALANCING_STRATEGIES;

// O rodízio é o mais fácil de prever: olhando os logs, dá para saber qual backend recebeu cada requisição.
export const DEFAULT_BALANCING_STRATEGY: BalancingStrategy = "round-robin";

export function parseBalancingStrategy(name: string): Result<BalancingStrategy, LocalizedText> {
    return isBalancingStrategy(name) ? succeed(name) : fail(PROXY_MESSAGES.unknownStrategy(name, Object.keys(BALANCING_STRATEGIES)));
}

// O balanceador só empresta os backends do grupo que a saúde diz estarem de pé. A contagem vem de fora porque outra rota
// pode emprestar os mesmos backends.
export function createLoadBalancer(strategy: BalancingStrategy, pool: BackendPool, inFlight: InFlightRequests): LoadBalancer {
    return BALANCING_STRATEGIES[strategy](pool, inFlight);
}

function isBalancingStrategy(name: string): name is BalancingStrategy {
    return Object.hasOwn(BALANCING_STRATEGIES, name);
}

// O que as estratégias têm em comum: emprestam um backend de pé, na ordem de vez, e contam os empréstimos em
// andamento. Cada uma só decide qual backend da ordem emprestar.
abstract class LendingBalancer implements LoadBalancer {
    private readonly rotation: Rotation;

    constructor(
        pool: BackendPool,
        protected readonly inFlight: InFlightRequests,
    ) {
        this.rotation = new Rotation(pool);
    }

    acquire(): Result<BackendLease, LocalizedText> {
        const order = this.rotation.takeTurn();
        return order.ok ? succeed(this.inFlight.lend(this.choose(order.value))) : order;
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
        return order.reduce((leastBusy, candidate) => (this.inFlight.countOf(candidate) < this.inFlight.countOf(leastBusy) ? candidate : leastBusy));
    }
}

// A ordem de vez entre os backends de pé: a cada chamada, ela começa um backend adiante. Contar a vez sobre os de
// pé, e não sobre a lista inteira, mantém o rodízio justo: a vez de um backend fora não cai sempre no seguinte.
class Rotation {
    private turn = 0;

    constructor(private readonly pool: BackendPool) {}

    takeTurn(): Result<BackendList, LocalizedText> {
        const available = this.pool.listAvailable();
        return isNonEmpty(available) ? succeed(this.rotateFromTurn(available)) : fail(this.pool.describeOutage());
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