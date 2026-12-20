import { lookup, type LookupAddress, type LookupOptions } from "node:dns";
import net from "node:net";
import type { BackendAddress } from "./backend-address.js";

type LookupCallback = (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void;
type Lookup = (hostname: string, options: LookupOptions, callback: LookupCallback) => void;

const lookupBackend = shareLookups(lookup as Lookup);

// A conexão com um backend, para uma requisição ou para uma sonda. Sem o algoritmo de Nagle, como a do cliente: num
// WebSocket, uma mensagem pequena não pode esperar a confirmação da anterior.
export function connectToBackend({ host, port }: BackendAddress): net.Socket {
    return net.connect({ host, port, lookup: lookupBackend as net.LookupFunction }).setNoDelay(true);
}

// Quem pede um nome que já está sendo consultado espera a mesma resposta. O Node resolve poucos nomes ao mesmo tempo, e o
// de um contêiner parado leva segundos para falhar: com uma consulta por sonda, as dele ocupariam todas as vagas, e um
// backend saudável pareceria fora do ar. Vale para opções iguais, como as de connectToBackend.
export function shareLookups(resolve: Lookup): Lookup {
    const waiting = new Map<string, LookupCallback[]>();
    const answerAll = (hostname: string, answer: Parameters<LookupCallback>): void => {
        const callbacks = waiting.get(hostname) ?? [];
        waiting.delete(hostname);
        callbacks.forEach((callback) => callback(...answer));
    };
    return (hostname, options, callback) => {
        const others = waiting.get(hostname);
        waiting.set(hostname, [...(others ?? []), callback]);
        if (others === undefined) {
            resolve(hostname, options, (...answer) => answerAll(hostname, answer));
        }
    };
}
