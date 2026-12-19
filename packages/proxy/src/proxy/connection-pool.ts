import type { ResponseHead } from "../http/incoming-response.js";
import { findKeepAliveTimeoutMs, shouldKeepAlive } from "../http/keep-alive.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";
import type { BackendHealth } from "./backend-health.js";
import type { PersistentConnection } from "./persistent-connection.js";

export interface PoolSettings {
    maxIdlePerBackend: number;
    // Quanto uma conexão pode ficar parada, se o backend não anunciar um prazo menor.
    idleMs: number;
}

// Menos que os 5 s de vários servidores de desenvolvimento, como o do Node: quem desiste da conexão parada é o frevo, e
// não o backend, no instante em que uma requisição sai por ela.
export const DEFAULT_POOL_SETTINGS: PoolSettings = { maxIdlePerBackend: 64, idleMs: 4_000 };
// Nenhuma conexão fica parada: cada requisição abre a sua, para um backend que se dê mal com as reaproveitadas.
export const NO_REUSE: PoolSettings = { maxIdlePerBackend: 0, idleMs: 0 };
// O prazo anunciado conta no relógio do backend, e o aviso de que a conexão fechou leva um tempo para chegar.
const ANNOUNCED_TIMEOUT_MARGIN_MS = 1_000;
const NOT_REUSABLE_MS = 0;

// As conexões abertas com os backends que estão paradas, à espera de uma requisição. Um pool só para todas as rotas, pelo
// endereço: a conexão é com o backend, e não com a rota. As que estão em uso não têm limite: nenhuma requisição espera
// por uma vaga.
export class ConnectionPool {
    private readonly idle = new Map<string, Set<PersistentConnection>>();

    constructor(private readonly settings: PoolSettings = DEFAULT_POOL_SETTINGS) {}

    get reusesConnections(): boolean {
        return this.settings.maxIdlePerBackend > 0;
    }

    // A usada por último: é a com menos chance de estar fechando, e as que sobram de um pico expiram sozinhas.
    take(backend: BackendAddress): PersistentConnection | undefined {
        const connection = [...this.idleWith(backend)].at(-1);
        if (connection !== undefined) {
            this.forget(connection);
        }
        return connection;
    }

    // Só para uma conexão limpa: a requisição já tinha saído inteira, e a resposta foi lida até o fim, sem sobras.
    keepAfter(head: ResponseHead, connection: PersistentConnection): void {
        const idleMs = this.chooseIdleMs(head);
        if (idleMs <= NOT_REUSABLE_MS || this.isFullFor(connection.backend)) {
            return connection.close();
        }
        this.keepFor(idleMs, connection);
    }

    closeIdle(backend: BackendAddress): void {
        [...this.idleWith(backend)].forEach((connection) => this.drop(connection));
    }

    private chooseIdleMs(head: ResponseHead): number {
        if (!shouldKeepAlive(head)) {
            return NOT_REUSABLE_MS;
        }
        const announcedMs = findKeepAliveTimeoutMs(head.headers);
        return announcedMs === undefined ? this.settings.idleMs : Math.min(this.settings.idleMs, announcedMs - ANNOUNCED_TIMEOUT_MARGIN_MS);
    }

    private isFullFor(backend: BackendAddress): boolean {
        return this.idleWith(backend).size >= this.settings.maxIdlePerBackend;
    }

    // Ninguém pediu nada por uma conexão parada: qualquer coisa que aconteça nela, até a chegada de bytes, a inutiliza.
    // Fechar por ociosidade é normal, e não diz nada sobre a saúde do backend. O resume é porque o corpo da resposta
    // anterior pode ter deixado o socket pausado, e pausado ele não percebe que o backend fechou.
    private keepFor(idleMs: number, connection: PersistentConnection): void {
        const drop = (): void => this.drop(connection);
        connection.deliverTo({ receive: drop, receiveEnd: drop, receiveFailure: drop });
        connection.expireAfter(idleMs, drop);
        connection.socket.resume();
        this.idle.set(serializeAuthority(connection.backend), this.idleWith(connection.backend).add(connection));
    }

    private drop(connection: PersistentConnection): void {
        this.forget(connection);
        connection.close();
    }

    private forget(connection: PersistentConnection): void {
        this.idleWith(connection.backend).delete(connection);
    }

    private idleWith(backend: BackendAddress): Set<PersistentConnection> {
        return this.idle.get(serializeAuthority(backend)) ?? new Set();
    }
}

// Quando um backend cai ou volta, as conexões paradas são do processo anterior, mesmo que o aviso de que elas fecharam
// não tenha chegado.
export function createConnectionPool(health: BackendHealth, settings: PoolSettings = DEFAULT_POOL_SETTINGS): ConnectionPool {
    const pool = new ConnectionPool(settings);
    health.watchTransitions((backend) => pool.closeIdle(backend));
    return pool;
}
