import { serializeAuthority, type BackendAddress } from "./backend-address.js";

const IDLE = 0;
const ONE_MORE = 1;
const ONE_LESS = -1;

// Um backend emprestado a uma requisição. Quem o pega o devolve ao terminar, qualquer que seja o desfecho:
// uma estratégia que conta as requisições em andamento depende disso.
export interface BackendLease {
    backend: BackendAddress;
    release: () => void;
}

// Requisições em andamento por backend: um empréstimo conta até ser devolvido. Inclui streams e WebSockets abertos,
// que só devolvem o backend quando terminam. É uma contagem só para todas as rotas: um backend que atende duas está
// ocupado com as requisições das duas.
export class InFlightRequests {
    private readonly counts = new Map<string, number>();

    lend(backend: BackendAddress): BackendLease {
        this.change(backend, ONE_MORE);
        return { backend, release: releaseOnce(() => this.change(backend, ONE_LESS)) };
    }

    countOf(backend: BackendAddress): number {
        return this.counts.get(serializeAuthority(backend)) ?? IDLE;
    }

    private change(backend: BackendAddress, difference: number): void {
        this.counts.set(serializeAuthority(backend), this.countOf(backend) + difference);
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
