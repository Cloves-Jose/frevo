import { succeed, type Result } from "../shared/result.js";
import { HEADER } from "./constants.js";
import { HTTP_MESSAGES } from "./messages.js";
import { completePart, failWith, INCOMPLETE, type PartResult, type ProtocolError } from "./parse-result.js";
import { decodeForMessage } from "./received-text.js";
import { STATUS_CODE } from "./status.js";

const NO_BODY_LENGTH = 0;
const NO_SURPLUS = 0;
const DIGITS_PATTERN = /^\d+$/;
const TRANSFER_CODING_SEPARATOR = ",";

// Lê o corpo inteiro a partir dos bytes que vêm depois da cabeça, cada um com o seu enquadramento. Enquanto o corpo não
// termina, é chamado de novo com todos os bytes recebidos até ali, e por isso um leitor serve a uma requisição só.
export type BodyReader = (received: Buffer) => PartResult<Buffer>;

// Os dados do corpo trazidos pelos bytes recebidos agora, e se o corpo terminou com eles.
export interface DecodedPiece {
    data: Buffer;
    done: boolean;
}

// Lê o corpo aos poucos, conforme os bytes chegam, para repassá-lo sem esperar o fim. Guarda o próprio estado:
// cada chamada recebe só os bytes novos.
export interface BodyDecoder {
    decode(received: Buffer): Result<DecodedPiece, ProtocolError>;
    // Quando a conexão fecha antes do fim: só o corpo sem tamanho nem chunked termina assim; os outros foram cortados.
    readonly endsAtClose: boolean;
    // Quantos bytes já vieram depois do fim do corpo: ninguém os pediu, e a conexão que os trouxe não serve a outra troca.
    readonly surplusBytes: number;
}

// RFC 9112 §6.3: sem Transfer-Encoding nem Content-Length, todo byte até o fechamento da conexão é do corpo.
export const UNTIL_CLOSE_DECODER: BodyDecoder = {
    endsAtClose: true,
    surplusBytes: NO_SURPLUS,
    decode: (received) => succeed({ data: received, done: false }),
};

export function createFixedLengthReader(length: number): BodyReader {
    return (received) => (received.length < length ? INCOMPLETE : completePart(received.subarray(0, length), length));
}

// Os bytes além do tamanho anunciado não são do corpo e ficam de fora.
export function createFixedLengthDecoder(length: number): BodyDecoder {
    let remaining = length;
    let surplusBytes = NO_SURPLUS;
    return {
        endsAtClose: false,
        get surplusBytes() {
            return surplusBytes;
        },
        decode: (received) => {
            const data = received.subarray(0, remaining);
            remaining -= data.length;
            surplusBytes += received.length - data.length;
            return succeed({ data, done: remaining === 0 });
        },
    };
}

export function parseContentLength(headers: Map<string, string>): Result<number, ProtocolError> {
    const contentLengthValue = headers.get(HEADER.CONTENT_LENGTH);
    if (contentLengthValue === undefined) {
        return succeed(NO_BODY_LENGTH);
    }

    // RFC 9112 §6.2: Content-Length é só dígitos; Number() aceitaria "1e3", "0x10" e " 5 ".
    if (!DIGITS_PATTERN.test(contentLengthValue)) {
        return failWith(STATUS_CODE.BAD_REQUEST, HTTP_MESSAGES.invalidContentLength(decodeForMessage(contentLengthValue)));
    }

    return succeed(Number(contentLengthValue));
}

export function parseTransferCodings(transferEncoding: string): string[] {
    return transferEncoding.split(TRANSFER_CODING_SEPARATOR).map((coding) => coding.trim().toLowerCase());
}
