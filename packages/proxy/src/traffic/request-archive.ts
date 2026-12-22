import { RETAINED_EXCHANGES } from "@frevo/events";
import type { HttpRequest } from "../http/request.js";
import { requestsWebSocket } from "../http/upgrade.js";

// As últimas 500 trocas com corpos de até 64 KiB ocupam no máximo 32 MiB: um corpo maior não é guardado.
export const MAX_REPLAY_BODY_BYTES = 64 * 1024;

// Um WebSocket repetido abriria um túnel sem ninguém do outro lado.
export function isReplayable(request: HttpRequest): boolean {
    return request.body.length <= MAX_REPLAY_BODY_BYTES && !requestsWebSocket(request);
}

// O que a repetição precisa para ser uma cópia fiel: a requisição, com o corpo, e de onde ela veio. Pelo endereço, o
// limite de requisições conta a repetição na cota do mesmo cliente, e o backend vê o mesmo X-Forwarded-For.
export interface ArchivedRequest {
    request: HttpRequest;
    clientAddress: string;
}

// As requisições das trocas recentes, para o painel pedir que sejam repetidas. Ficam só no servidor: os eventos levam o
// tamanho do corpo, e não ele.
export class RequestArchive {
    private readonly requests = new Map<string, ArchivedRequest>();

    constructor(private readonly capacity = RETAINED_EXCHANGES) {}

    // O corpo pode ser um pedaço do buffer da conexão, que guardaria o resto dele junto: a cópia fica só com o corpo.
    keep(exchangeId: string, { request, clientAddress }: ArchivedRequest): void {
        this.requests.set(exchangeId, { request: { ...request, body: Buffer.from(request.body) }, clientAddress });
        this.evictOldest();
    }

    find(exchangeId: string): ArchivedRequest | undefined {
        return this.requests.get(exchangeId);
    }

    // A primeira do Map é a que chegou primeiro.
    private evictOldest(): void {
        if (this.requests.size <= this.capacity) {
            return;
        }
        const [oldestId = ""] = this.requests.keys();
        this.requests.delete(oldestId);
    }
}
