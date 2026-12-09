import { isNonEmpty, type NonEmptyArray } from "../shared/non-empty-array.js";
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

const NOTHING_TO_RELEASE = (): void => undefined;

// Cada backend recebe uma requisição, em rodízio. Com um backend só, é sempre ele.
export function createRoundRobin(backends: BackendList): LoadBalancer {
    return new RoundRobin(backends);
}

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
