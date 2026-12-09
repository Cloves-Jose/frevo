import { LF } from "../http/constants.js";
import { serializeAuthority, type BackendAddress, type BackendList } from "./backend-address.js";

const NO_BACKEND_AVAILABLE = "Nenhum backend está disponível para atender a requisição:";
const LIST_ITEM_MARKER = "- ";

// O que o proxy sabe de cada backend: de pé, e recebendo a sua vez no rodízio, ou fora, com o motivo.
// Todos começam de pé: a primeira requisição ou a primeira sonda é que descobre um backend fora do ar.
export class BackendHealth {
    private readonly downReasons = new Map<BackendAddress, string>();

    constructor(private readonly backends: BackendList) {}

    listAll(): BackendList {
        return this.backends;
    }

    // Na ordem da linha de comando, para que o rodízio entre os que restam continue previsível.
    listAvailable(): BackendAddress[] {
        return this.backends.filter((backend) => this.isAvailable(backend));
    }

    // Só a mudança de estado vai para o log: um backend que continua fora não repete o aviso a cada sonda.
    markDown(backend: BackendAddress, reason: string): void {
        if (this.isAvailable(backend)) {
            console.warn(`Fora do rodízio. ${reason}`);
        }
        this.downReasons.set(backend, reason);
    }

    markUp(backend: BackendAddress): void {
        if (this.downReasons.delete(backend)) {
            console.log(`O backend em ${serializeAuthority(backend)} voltou ao rodízio`);
        }
    }

    // Para a resposta 503: por que cada backend está fora, com as mesmas dicas dos erros de conexão.
    describeOutage(): string {
        const reasons = [...this.downReasons.values()].map((reason) => LIST_ITEM_MARKER + reason);
        return [NO_BACKEND_AVAILABLE, ...reasons].join(LF);
    }

    private isAvailable(backend: BackendAddress): boolean {
        return !this.downReasons.has(backend);
    }
}
