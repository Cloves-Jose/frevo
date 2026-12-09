import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { HEAD_TERMINATOR, NOT_FOUND_INDEX } from "../../src/http/constants.js";
import { statusOf } from "./http-response.js";
import { LOCALHOST } from "./tcp-server.js";

// Pausa entre escritas para que cada pedaço tenda a chegar ao servidor em um evento "data" separado.
const DEFAULT_PAUSE_MS = 5;
const CONTENT_LENGTH_PATTERN = /content-length: (\d+)/i;

// O que enviar, para onde e com que intervalo entre os pedaços.
export interface Delivery {
  port: number;
  pieces: string[];
  pauseMs?: number;
}

export interface ConversationScript extends Delivery {
  expectedResponses: number;
}

export interface Conversation {
  responses: string[];
  closedByServer: boolean;
}

interface SplitResponses {
  responses: string[];
  remaining: Buffer;
}

// Envia os pedaços e encerra a conexão depois de receber todas as respostas esperadas, a menos que o
// servidor feche antes: nesse caso, closedByServer indica isso.
export function converse(script: ConversationScript): Promise<Conversation> {
  return new Promise((resolve, reject) => {
    const recorder = new ConversationRecorder(script.expectedResponses);
    const socket = net.connect(script.port, LOCALHOST, () => void writeSlowly(socket, script));
    socket.setNoDelay(true);

    socket.on("data", (chunk: Buffer) => {
      recorder.receive(chunk);
      endWhenAnswered(socket, recorder);
    });
    socket.on("end", () => recorder.recordServerEnd());
    socket.on("close", () => resolve(recorder.toConversation()));
    socket.on("error", reject);
  });
}

export function statusCodesOf(conversation: Conversation): string[] {
  return conversation.responses.map(statusOf);
}

export async function sendRaw(port: number, raw: Buffer): Promise<string> {
  const conversation = await converse({ port, pieces: [raw.toString()], expectedResponses: 1 });
  return conversation.responses[0] ?? "";
}

// Sem enquadrar as respostas: guarda tudo até o servidor fechar. Serve para respostas que o converse não
// saberia delimitar, como a de HEAD, que anuncia um Content-Length sem trazer o corpo.
export function receiveUntilClosed(delivery: Delivery): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = "";
    const socket = net.connect(delivery.port, LOCALHOST, () => void writeSlowly(socket, delivery));

    socket.on("data", (chunk: Buffer) => (received += chunk.toString()));
    socket.on("close", () => resolve(received));
    socket.on("error", reject);
  });
}

// Envia os pedaços e vai embora assim que o texto esperado chega, sem esperar o fim da conversa: para respostas que
// não terminam (um stream de eventos) e para conexões que deixaram de ser HTTP (depois de um 101).
export function receiveUntilContains(delivery: Delivery, expected: string): Promise<string> {
  return new Promise((resolve, reject) => {
    let received = "";
    const socket = net.connect(delivery.port, LOCALHOST, () => void writeSlowly(socket, delivery));

    socket.on("data", (chunk: Buffer) => {
      received += chunk.toString();
      if (received.includes(expected)) {
        socket.destroy();
        resolve(received);
      }
    });
    socket.on("close", () => reject(new Error(`A conexão fechou sem trazer "${expected}". Chegou: ${JSON.stringify(received)}`)));
    socket.on("error", reject);
  });
}

// Envia um RST em vez do FIN normal: do lado do servidor, isso vira um ECONNRESET no evento "error".
export function connectAndReset(port: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, LOCALHOST, () => {
      socket.resetAndDestroy();
      resolve();
    });
    socket.on("error", reject);
  });
}

// Com allowHalfOpen, o cliente recebe o FIN do servidor e não fecha o lado dele, como um cliente
// descuidado; quem precisa liberar a conexão é o servidor.
export function rejectWithoutClosing(port: number, raw: Buffer): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ port, host: LOCALHOST, allowHalfOpen: true }, () => socket.write(raw));

    // Sem consumir os dados, o stream fica pausado e o Node nunca emite "end".
    socket.resume();
    socket.on("end", () => resolve(socket));
    socket.on("error", reject);
  });
}

class ConversationRecorder {
  private readonly responses: string[] = [];
  private pending: Buffer = Buffer.alloc(0);
  private closedByServer = false;

  constructor(private readonly expectedResponses: number) {}

  receive(chunk: Buffer): void {
    const split = splitCompleteResponses(Buffer.concat([this.pending, chunk]));
    this.responses.push(...split.responses);
    this.pending = split.remaining;
  }

  hasAllResponses(): boolean {
    return this.responses.length === this.expectedResponses;
  }

  recordServerEnd(): void {
    this.closedByServer = this.responses.length < this.expectedResponses;
  }

  toConversation(): Conversation {
    return { responses: this.responses, closedByServer: this.closedByServer };
  }
}

function endWhenAnswered(socket: net.Socket, recorder: ConversationRecorder): void {
  if (recorder.hasAllResponses()) {
    socket.end();
  }
}

async function writeSlowly(socket: net.Socket, delivery: Delivery): Promise<void> {
  const pauseMs = delivery.pauseMs ?? DEFAULT_PAUSE_MS;
  for (const piece of delivery.pieces) {
    await writeThenPause(socket, { piece, pauseMs });
  }
}

// Depois que o servidor fecha, os pedaços restantes são descartados em vez de escritos num socket encerrado.
async function writeThenPause(socket: net.Socket, write: { piece: string; pauseMs: number }): Promise<void> {
  if (socket.writable) {
    socket.write(write.piece);
  }
  await delay(write.pauseMs);
}

function splitCompleteResponses(buffer: Buffer): SplitResponses {
  const length = firstResponseLength(buffer);
  if (length === undefined) {
    return { responses: [], remaining: buffer };
  }

  const rest = splitCompleteResponses(buffer.subarray(length));
  return { responses: [buffer.subarray(0, length).toString(), ...rest.responses], remaining: rest.remaining };
}

// Tamanho da primeira resposta do buffer, se ela já chegou inteira; undefined enquanto ainda falta algo.
function firstResponseLength(buffer: Buffer): number | undefined {
  const headEnd = buffer.indexOf(HEAD_TERMINATOR);
  if (headEnd === NOT_FOUND_INDEX) {
    return undefined;
  }

  const responseLength = headEnd + HEAD_TERMINATOR.length + announcedBodyLength(buffer.subarray(0, headEnd));
  return buffer.length >= responseLength ? responseLength : undefined;
}

function announcedBodyLength(head: Buffer): number {
  const contentLength = CONTENT_LENGTH_PATTERN.exec(head.toString())?.[1];
  if (contentLength === undefined) {
    throw new Error("Resposta sem Content-Length: o converse não sabe onde ela termina");
  }
  return Number(contentLength);
}
