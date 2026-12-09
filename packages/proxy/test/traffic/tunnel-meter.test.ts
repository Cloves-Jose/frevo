import { COMPLETION, EXCHANGE_KIND, FRAMING, TUNNEL_CLOSER } from "@frevo/events";
import type net from "node:net";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { ProtocolSwitch } from "../../src/http/response.js";
import { createHttpServer } from "../../src/server.js";
import { recordTraffic } from "../../src/traffic/traffic-recording.js";
import { meterTunnel } from "../../src/traffic/tunnel-meter.js";
import { HOST, rawRequest } from "../support/http-request.js";
import { receiveUntilClosed, receiveUntilContains, type Delivery } from "../support/tcp-client.js";
import { closeServer, listenOnFreePort, silenceServerLogs } from "../support/tcp-server.js";
import { settingsRecordingTo, TrafficLog } from "../support/traffic.js";

const UPGRADE_REQUEST = rawRequest(["GET /eco HTTP/1.1", HOST, "Connection: Upgrade", "Upgrade: eco"]).toString();
const MESSAGE = "ping";
const FAREWELL = "tchau";

beforeAll(() => {
  silenceServerLogs();
});

describe("meterTunnel", () => {
  it("conta os bytes de cada sentido, inclusive os que chegaram no mesmo pacote do pedido", async () => {
    const log = new TrafficLog();

    await talkThrough({ protocolSwitch: echoSwitch(), log }, (port) => receiveUntilContains({ port, pieces: [UPGRADE_REQUEST + MESSAGE] }, MESSAGE));

    await vi.waitFor(() => expect(log.finished().outcome).toEqual({
      completion: COMPLETION.COMPLETE,
      bodyBytes: 0,
      tunnel: { bytesToBackend: MESSAGE.length, bytesToClient: MESSAGE.length, closedBy: TUNNEL_CLOSER.CLIENT },
    }));
  });

  it("descreve a troca como um WebSocket, sem enquadramento de corpo", async () => {
    const log = new TrafficLog();

    await talkThrough({ protocolSwitch: echoSwitch(), log }, (port) => receiveUntilContains({ port, pieces: [UPGRADE_REQUEST, MESSAGE] }, MESSAGE));

    expect(log.started()).toMatchObject({ kind: EXCHANGE_KIND.WEBSOCKET, response: { status: 101, framing: FRAMING.NONE } });
  });

  it("diz que o lado do backend fechou o túnel quando o fim parte do servidor", async () => {
    const log = new TrafficLog();
    const delivery = (port: number): Delivery => ({ port, pieces: [UPGRADE_REQUEST] });

    await talkThrough({ protocolSwitch: farewellSwitch(), log }, (port) => receiveUntilClosed(delivery(port)));

    await vi.waitFor(() => expect(log.finished().outcome?.tunnel).toEqual({ bytesToBackend: 0, bytesToClient: FAREWELL.length, closedBy: TUNNEL_CLOSER.BACKEND }));
  });

  it("marca como abandonada a troca descartada antes de o túnel abrir, e libera o que ela segura", () => {
    const onEnd = vi.fn();
    const discard = vi.fn();

    meterTunnel({ ...echoSwitch(), discard }, onEnd).discard?.();

    expect([onEnd.mock.calls, discard.mock.calls.length]).toEqual([[[{ completion: COMPLETION.ABANDONED, bodyBytes: 0 }]], 1]);
  });
});

// O que o cliente envia depois do 101 volta para ele, inclusive o que já tinha chegado.
function echoSwitch(): ProtocolSwitch {
  return {
    protocol: "eco",
    takeOver: (socket, received) => {
      socket.write(received);
      socket.pipe(socket);
    },
  };
}

// O servidor se despede e fecha: o fim do túnel parte dele.
function farewellSwitch(): ProtocolSwitch {
  return { protocol: "eco", takeOver: (socket: net.Socket) => socket.end(FAREWELL) };
}

// O servidor de teste: responde toda requisição com a troca de protocolo, e registra o tráfego.
interface SwitchingServer {
  protocolSwitch: ProtocolSwitch;
  log: TrafficLog;
}

async function talkThrough<T>({ protocolSwitch, log }: SwitchingServer, talk: (port: number) => Promise<T>): Promise<T> {
  const server = createHttpServer(recordTraffic(async () => protocolSwitch, settingsRecordingTo(log)));
  const port = await listenOnFreePort(server);
  try {
    return await talk(port);
  } finally {
    await closeServer(server);
  }
}
