import { Readable } from "node:stream";
import { hasKnownLength, type OpenEndedBody, type StreamedBody } from "../http/response.js";
import { LocalizedError } from "../shared/localized-text.js";
import type { Wait } from "../shared/wait.js";
import { CHAOS_MESSAGES } from "./messages.js";

// Um erro no stream descarta o que ainda não foi lido dele: a pausa dá tempo de a primeira parte chegar ao cliente.
const DELIVERY_MS = 50;

// O mesmo corpo, que falha no meio: quem escreve a resposta derruba a conexão do cliente, como faria se o backend
// tivesse caído. O tamanho anunciado continua o original, e é por ele que o cliente percebe que faltou.
export function cutBody(body: StreamedBody | OpenEndedBody, wait: Wait): StreamedBody | OpenEndedBody {
    const open = (): Readable => Readable.from(readUntilCut(body, wait), { objectMode: false });
    return { ...body, open };
}

// O corte vem mesmo se o corpo acabar antes dele (um stream vazio): a resposta foi marcada como cortada.
async function* readUntilCut(body: StreamedBody | OpenEndedBody, wait: Wait): AsyncGenerator<Buffer> {
    let remaining = hasKnownLength(body) ? halfOf(body.length) : undefined;
    for await (const chunk of body.open() as AsyncIterable<Buffer>) {
        // Sem um tamanho conhecido, o meio é o do primeiro pedaço: um stream de eventos pode não ter fim.
        remaining ??= halfOf(chunk.length);
        yield chunk.subarray(0, remaining);
        remaining -= chunk.length;
        if (remaining <= 0) {
            break;
        }
    }
    await wait(DELIVERY_MS);
    throw new LocalizedError(CHAOS_MESSAGES.bodyCut);
}

function halfOf(length: number): number {
    return Math.floor(length / 2);
}
