import { COMPLETION, TUNNEL_CLOSER, type TunnelCloser } from "@frevo/events";
import type net from "node:net";
import type { ProtocolSwitch } from "../http/response.js";
import type { OutcomeListener } from "./body-meter.js";

const NO_BODY_BYTES = 0;

// A mesma troca de protocolo, medida pelo lado do cliente: os contadores do socket dizem quantos bytes passaram em
// cada sentido, sem que o túnel precise saber que está sendo observado.
export function meterTunnel(protocolSwitch: ProtocolSwitch, onEnd: OutcomeListener): ProtocolSwitch {
    return {
        ...protocolSwitch,
        takeOver: (socket, received) => {
            new TunnelMeter({ socket, received }, onEnd).watch();
            protocolSwitch.takeOver(socket, received);
        },
        discard: () => discardAbandoned(protocolSwitch, onEnd),
    };
}

interface TakenConnection {
    socket: net.Socket;
    received: Buffer;
}

// O cliente foi embora antes do 101: o túnel nunca abriu.
function discardAbandoned(protocolSwitch: ProtocolSwitch, onEnd: OutcomeListener): void {
    onEnd({ completion: COMPLETION.ABANDONED, bodyBytes: NO_BODY_BYTES });
    protocolSwitch.discard?.();
}

class TunnelMeter {
    // Os bytes que o cliente já tinha enviado depois da requisição foram lidos do socket antes do túnel, mas são dele.
    private readonly readAtStart: number;
    private readonly writtenAtStart: number;
    private closer: TunnelCloser | undefined;

    constructor(
        private readonly taken: TakenConnection,
        private readonly onEnd: OutcomeListener,
    ) {
        this.readAtStart = taken.socket.bytesRead - taken.received.length;
        this.writtenAtStart = taken.socket.bytesWritten;
    }

    // Quem fecha primeiro decide: o fim vindo do cliente ("end") ou o fim enviado a ele ("finish"), que o túnel só
    // envia porque o backend fechou. Uma falha do cliente conta como dele; a do backend derruba o cliente sem nenhum
    // dos dois eventos.
    watch(): void {
        const { socket } = this.taken;
        socket.once("end", () => this.decideCloser(TUNNEL_CLOSER.CLIENT));
        socket.once("error", () => this.decideCloser(TUNNEL_CLOSER.CLIENT));
        socket.once("finish", () => this.decideCloser(TUNNEL_CLOSER.BACKEND));
        socket.once("close", () => this.report());
    }

    private decideCloser(closer: TunnelCloser): void {
        this.closer ??= closer;
    }

    private report(): void {
        const { socket } = this.taken;
        this.onEnd({
            completion: COMPLETION.COMPLETE,
            bodyBytes: NO_BODY_BYTES,
            tunnel: {
                bytesToBackend: socket.bytesRead - this.readAtStart,
                bytesToClient: socket.bytesWritten - this.writtenAtStart,
                closedBy: this.closer ?? TUNNEL_CLOSER.BACKEND,
            },
        });
    }
}
