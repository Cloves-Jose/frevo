import type net from "node:net";
import { Readable } from "node:stream";
import type { BodyDecoder, DecodedPiece } from "../http/message-body.js";
import { LocalizedError } from "../shared/localized-text.js";
import type { BackendAddress } from "./backend-address.js";
import { describeTruncatedResponse, describeUnreadableResponse, type BackendFailure } from "./backend-failure.js";

// O que o corpo precisa da troca: a conexão de onde os bytes vêm e o backend, para explicar uma falha.
export interface BodySource {
    socket: net.Socket;
    backend: BackendAddress;
}

// O corpo da resposta do backend, entregue a quem o lê conforme chega. O socket só é lido enquanto quem lê consome:
// se o buffer do stream enche (o cliente lê devagar), o socket é pausado, a janela do TCP fecha, e o backend
// espera. Assim a memória usada não depende do tamanho do corpo nem da velocidade do cliente.
export class BackendBodyStream extends Readable {
    private finished = false;

    constructor(
        private readonly source: BodySource,
        private readonly decoder: BodyDecoder,
    ) {
        super();
        // Uma falha antes de alguém começar a ler (o backend cai enquanto a cabeça vai para o cliente) chega a quem
        // ler pelo próprio stream, que fica destruído com o erro; sem um ouvinte, o evento derrubaria o processo.
        this.on("error", () => undefined);
    }

    // Os bytes novos da conexão, já sem a cabeça da resposta.
    receive(received: Buffer): void {
        const piece = this.decoder.decode(received);
        if (!piece.ok) {
            return this.receiveFailure(describeUnreadableResponse(this.source.backend, piece.error));
        }
        this.pushPiece(piece.value);
    }

    // O backend fechou o lado dele: é o fim do corpo que vai até o fechamento; para os outros, um corte.
    receiveEnd(): void {
        if (this.decoder.endsAtClose) {
            return this.finish();
        }
        this.receiveFailure(describeTruncatedResponse(this.source.backend));
    }

    // Com a cabeça já enviada, não há mais status para dar ao cliente: o erro interrompe a leitura do corpo, e quem
    // escreve a resposta derruba a conexão do cliente, que percebe pelo enquadramento que ela veio incompleta.
    receiveFailure(failure: BackendFailure): void {
        if (this.finished) {
            return;
        }
        this.destroy(new LocalizedError(failure.message));
    }

    // Chamado quando quem lê quer mais dados.
    override _read(): void {
        this.source.socket.resume();
    }

    // Destruir o stream antes do fim (o cliente foi embora, a resposta não vai ser enviada) encerra a conexão com
    // o backend, que senão continuaria aberta, produzindo um corpo que ninguém vai ler.
    override _destroy(error: Error | null, callback: (error?: Error | null) => void): void {
        this.source.socket.destroy();
        callback(error);
    }

    private pushPiece({ data, done }: DecodedPiece): void {
        if (data.length > 0 && !this.push(data)) {
            this.source.socket.pause();
        }
        if (done) {
            this.finish();
        }
    }

    // A troca acaba com o corpo: a conexão com o backend fecha, e os dados que ainda estão no stream esperam quem lê.
    private finish(): void {
        this.finished = true;
        this.push(null);
        this.source.socket.destroy();
    }
}
