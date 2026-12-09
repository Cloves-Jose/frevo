import net from "node:net";
import { isComplete } from "../../src/http/parse-result.js";
import { parseRequest, type HttpRequest, type ParseResult } from "../../src/http/request.js";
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
