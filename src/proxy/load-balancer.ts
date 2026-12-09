import { isNonEmpty, type NonEmptyArray } from "../shared/non-empty-array.js";
import { fail, succeed, type Result } from "../shared/result.js";
import type { BackendAddress } from "./backend-address.js";

// Pelo menos um backend: sem nenhum, o frevo não é um proxy, e atende as rotas da própria aplicação.
export type BackendList = NonEmptyArray<BackendAddress>;

// Um backend emprestado a uma requisição. Quem o pega o devolve ao terminar, qualquer que seja o desfecho:
// uma estratégia que conta as requisições em andamento depende disso.
export interface BackendLease {
    backend: BackendAddress;
    release: () => void;
}

// Escolhido uma vez, na partida: a cada requisição, o handler só pede um backend.
export interface LoadBalancer {
    // Consome a vez: duas chamadas seguidas podem emprestar backends diferentes.
    acquire(): BackendLease;
}

// A escolha da estratégia acontece só aqui: quem pede um backend não sabe qual delas o emprestou.
const BALANCING_STRATEGIES = {
    "round-robin": (backends: BackendList): LoadBalancer => new RoundRobin(backends),
    "least-connections": (backends: BackendList): LoadBalancer => new LeastConnections(backends),
};
const NOTHING_TO_RELEASE = (): void => undefined;
const IDLE = 0;
const ONE_MORE = 1;
const ONE_LESS = -1;

export type BalancingStrategy = keyof typeof BALANCING_STRATEGIES;

// O rodízio é o mais fácil de prever: olhando os logs, dá para saber qual backend recebeu cada requisição.
export const DEFAULT_BALANCING_STRATEGY: BalancingStrategy = "round-robin";

export function parseBalancingStrategy(name: string): Result<BalancingStrategy, string> {
    return isBalancingStrategy(name) ? succeed(name) : fail(describeUnknownStrategy(name));
}

export function createLoadBalancer(strategy: BalancingStrategy, backends: BackendList): LoadBalancer {
    return BALANCING_STRATEGIES[strategy](backends);
}

function isBalancingStrategy(name: string): name is BalancingStrategy {
    return Object.hasOwn(BALANCING_STRATEGIES, name);
}

function describeUnknownStrategy(name: string): string {
    return `Estratégia de balanceamento desconhecida: "${name}". Use ${Object.keys(BALANCING_STRATEGIES).join(" ou ")}`;
}

// Cada backend recebe uma requisição, em rodízio. Com um backend só, é sempre ele.
class RoundRobin implements LoadBalancer {
    private readonly rotation: Rotation;

    constructor(backends: BackendList) {
        this.rotation = new Rotation(backends);
    }

    acquire(): BackendLease {
        const [backend] = this.rotation.takeTurn();
        return { backend, release: NOTHING_TO_RELEASE };
    }
}

// O backend com menos requisições em andamento (com uma conexão por requisição, são as conexões abertas com ele).
// No empate, vale a ordem de vez: requisições uma de cada vez, o comum em desenvolvimento, deixam todos os backends
// com zero, e sem o desempate iriam sempre para o primeiro.
class LeastConnections implements LoadBalancer {
    private readonly rotation: Rotation;
    private readonly inFlight = new Map<BackendAddress, number>();

    constructor(backends: BackendList) {
        this.rotation = new Rotation(backends);
    }

    acquire(): BackendLease {
        const backend = this.findLeastBusy(this.rotation.takeTurn());
        this.countInFlight(backend, ONE_MORE);
        return { backend, release: releaseOnce(() => this.countInFlight(backend, ONE_LESS)) };
    }

    // O "menor que" estrito mantém, no empate, o backend que vem antes na ordem de vez.
    private findLeastBusy(order: BackendList): BackendAddress {
        return order.reduce((leastBusy, candidate) => (this.inFlightOf(candidate) < this.inFlightOf(leastBusy) ? candidate : leastBusy));
    }

    private countInFlight(backend: BackendAddress, change: number): void {
        this.inFlight.set(backend, this.inFlightOf(backend) + change);
    }

    private inFlightOf(backend: BackendAddress): number {
        return this.inFlight.get(backend) ?? IDLE;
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

// A ordem de vez dos backends: a cada chamada, ela começa um backend adiante.
class Rotation {
    private turn = 0;

    constructor(private readonly backends: BackendList) {}

    takeTurn(): BackendList {
        const start = this.turn;
        this.turn = (start + 1) % this.backends.length;
        return rotate(this.backends, start);
    }
}

// A rotação mantém o tamanho da lista; o isNonEmpty só prova isso ao TypeScript.
function rotate(backends: BackendList, start: number): BackendList {
    const order = [...backends.slice(start), ...backends.slice(0, start)];
    return isNonEmpty(order) ? order : backends;
}
