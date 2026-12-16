import type net from "node:net";

// Uma ponta do túnel: o socket, e os bytes que já tinham chegado por ele quando o túnel abriu (no mesmo pacote que a
// requisição ou que o 101, por exemplo).
export interface TunnelEnd {
    socket: net.Socket;
    received: Buffer;
}

// Depois da troca de protocolo, o proxy não entende mais o que passa (os frames do WebSocket são conversa entre o
// cliente e o backend): ele copia os bytes de um lado para o outro, nos dois sentidos. O pipe respeita o
// backpressure, e repassa o fim de um sentido (o FIN) ao outro lado.
export function openTunnel(client: TunnelEnd, backend: TunnelEnd): void {
    connectOneWay(client, backend.socket);
    connectOneWay(backend, client.socket);
}

// Quando um lado termina, o pipe encerra o outro depois de enviar o que já recebeu. Quando um lado falha ou é cortado
// (no encerramento do frevo), o pipe só se desfaz, e o outro ficaria aberto à toa: ele cai junto, porque o que ainda
// viria por ali se perdeu.
function connectOneWay(from: TunnelEnd, to: net.Socket): void {
    to.write(from.received);
    from.socket.pipe(to);
    from.socket.on("error", () => to.destroy());
    from.socket.on("close", () => destroyUnlessEnded(from.socket, to));
}

function destroyUnlessEnded(from: net.Socket, to: net.Socket): void {
    if (!from.readableEnded) {
        to.destroy();
    }
}
