import net from "node:net";
import { isComplete } from "../../src/http/parse-result.js";
import { parseRequest, type HttpRequest, type ParseResult } from "../../src/http/request.js";
import { closeServer, listenOnFreePort } from "./tcp-server.js";

// O que o backend faz depois de receber a requisição inteira.
export type BackendBehavior = (socket: net.Socket) => void;

export interface FakeBackend {
  port: number;
  received: HttpRequest[];
  close: () => Promise<void>;
}

// Um backend controlado pelo teste. Ele lê as requisições com o parser do próprio frevo, o que também
// confirma que o proxy envia HTTP válido, e responde como o comportamento mandar.
export async function startFakeBackend(behave: BackendBehavior): Promise<FakeBackend> {
  const received: HttpRequest[] = [];
  const server = net.createServer((socket) => receiveRequest(socket, (request) => {
    received.push(request);
    behave(socket);
  }));
  const port = await listenOnFreePort(server);

  return { port, received, close: () => closeServer(server) };
}

export function replyWith(raw: Buffer): BackendBehavior {
  return (socket) => socket.end(raw);
}

// Responde e mantém a conexão aberta: só o enquadramento da resposta diz onde ela termina.
export function replyWithoutClosing(raw: Buffer): BackendBehavior {
  return (socket) => socket.write(raw);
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

function receiveRequest(socket: net.Socket, onRequest: (request: HttpRequest) => void): void {
  let buffer = Buffer.alloc(0);
  socket.on("data", (chunk: Buffer) => {
    buffer = Buffer.concat([buffer, chunk]);
    deliverIfComplete(parseRequest(buffer), onRequest);
  });
  // O proxy derruba a conexão assim que tem um desfecho; um ECONNRESET aqui não é falha do teste.
  socket.on("error", () => undefined);
}

function deliverIfComplete(result: ParseResult, onRequest: (request: HttpRequest) => void): void {
  if (isComplete(result)) {
    onRequest(result.request);
  }
}
