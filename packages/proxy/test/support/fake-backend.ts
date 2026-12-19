import net from "node:net";
import { isComplete } from "../../src/http/parse-result.js";
import { RequestStream } from "../../src/http/request-stream.js";
import type { HttpRequest } from "../../src/http/request.js";
import { rawResponse } from "./http-response.js";
import { closeServer, listenOnFreePort } from "./tcp-server.js";

// Um backend de eventos (SSE): a cabeça e o primeiro evento juntos, e o segundo depois de uma pausa.
export const EVENT_STREAM_HEAD = rawResponse(["HTTP/1.1 200 OK", "Content-Type: text/event-stream", "Cache-Control: no-cache"]);
export const FIRST_EVENT = Buffer.concat([EVENT_STREAM_HEAD, Buffer.from("data: um\n\n")]);
export const SECOND_EVENT = Buffer.from("data: dois\n\n");
// Bem mais longa que um teste: o backend ainda não terminou quando o teste confere o que chegou.
export const LONG_PAUSE_MS = 10_000;

// O que o backend faz depois de receber a requisição inteira.
export type BackendBehavior = (socket: net.Socket) => void;

export interface FakeBackend {
  port: number;
  received: HttpRequest[];
  // Todas as conexões que o backend aceitou até agora, inclusive as que já fecharam.
  countConnections: () => number;
  close: () => Promise<void>;
}

// Um backend controlado pelo teste. Ele lê as requisições com o parser do próprio frevo, o que também
// confirma que o proxy envia HTTP válido, e responde como o comportamento mandar.
export async function startFakeBackend(behave: BackendBehavior): Promise<FakeBackend> {
  const received: HttpRequest[] = [];
  const sockets: net.Socket[] = [];
  const server = net.createServer((socket) => {
    sockets.push(socket);
    receiveRequests(socket, (request) => {
      received.push(request);
      behave(socket);
    });
  });
  const port = await listenOnFreePort(server);
  // O frevo mantém as conexões abertas depois da resposta, e o servidor só termina de fechar sem nenhuma.
  const close = (): Promise<void> => {
    sockets.forEach((socket) => socket.destroy());
    return closeServer(server);
  };

  return { port, received, countConnections: () => sockets.length, close };
}

export function replyWith(raw: Buffer): BackendBehavior {
  return (socket) => socket.end(raw);
}

// Responde e mantém a conexão aberta: só o enquadramento da resposta diz onde ela termina.
export function replyWithoutClosing(raw: Buffer): BackendBehavior {
  return (socket) => socket.write(raw);
}

// Responde em pedaços, com uma pausa antes de cada um depois do primeiro, e fecha depois do último: como um
// backend que transmite eventos (SSE) conforme eles acontecem.
export function replyInPieces(pieces: Buffer[], pauseMs: number): BackendBehavior {
  return (socket) => {
    const timers = pieces.map((piece, index) => setTimeout(() => socket.write(piece), index * pauseMs));
    timers.push(setTimeout(() => socket.end(), pieces.length * pauseMs));
    // Se o proxy fechar a conexão antes, o resto não tem mais para onde ir.
    socket.on("close", () => timers.forEach(clearTimeout));
  };
}

// O 101 com que um backend aceita o WebSocket. O Sec-WebSocket-Accept é o do exemplo da RFC 6455 §1.3: o frevo não o
// confere, só o repassa.
export const SWITCH_TO_WEBSOCKET = rawResponse([
  "HTTP/1.1 101 Switching Protocols",
  "Connection: Upgrade",
  "Upgrade: websocket",
  "Sec-WebSocket-Accept: s3pPLMBiTxaQ9kYGzzhZRbK+xOo=",
]);

// Aceita o WebSocket, envia a saudação no mesmo pacote do 101 e devolve tudo o que receber depois. Os bytes não
// precisam ser frames de verdade: o túnel não os interpreta.
export function acceptWebSocketAndEcho(greeting: string): BackendBehavior {
  return (socket) => {
    socket.write(Buffer.concat([SWITCH_TO_WEBSOCKET, Buffer.from(greeting)]));
    socket.on("data", (chunk: Buffer) => socket.write(chunk));
  };
}

// Aceita o WebSocket, envia a despedida e fecha a conexão.
export function acceptWebSocketAndClose(farewell: string): BackendBehavior {
  return (socket) => socket.end(Buffer.concat([SWITCH_TO_WEBSOCKET, Buffer.from(farewell)]));
}

export const neverReply: BackendBehavior = () => undefined;

export const resetConnection: BackendBehavior = (socket) => socket.resetAndDestroy();

// Uma porta que acabou de ser liberada: conectar nela dá ECONNREFUSED, como um backend que não está rodando.
export async function findUnusedPort(): Promise<number> {
  const server = net.createServer();
  const port = await listenOnFreePort(server);
  await closeServer(server);

  return port;
}

// Uma requisição depois da outra, na mesma conexão. Depois de um 101, os bytes não formam mais requisições: são do
// comportamento, que os lê se quiser (os frames de um WebSocket, por exemplo).
function receiveRequests(socket: net.Socket, onRequest: (request: HttpRequest) => void): void {
  const stream = new RequestStream();
  socket.on("data", (chunk: Buffer) => {
    stream.append(chunk);
    deliverComplete(stream, onRequest);
  });
  // O proxy derruba a conexão assim que tem um desfecho; um ECONNRESET aqui não é falha do teste.
  socket.on("error", () => undefined);
}

function deliverComplete(stream: RequestStream, onRequest: (request: HttpRequest) => void): void {
  let result = stream.next();
  while (isComplete(result)) {
    onRequest(result.request);
    result = stream.next();
  }
}
