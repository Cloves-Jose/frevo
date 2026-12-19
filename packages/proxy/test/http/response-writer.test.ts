import { PassThrough, Readable, Writable } from "node:stream";
import { setImmediate as nextTurn } from "node:timers/promises";
import { describe, expect, it, vi } from "vitest";
import { HEAD_TERMINATOR } from "../../src/http/constants.js";
import type { HttpResponse } from "../../src/http/response.js";
import { ResponseWriter, type WriteOptions } from "../../src/http/response-writer.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { ALL_BYTE_VALUES } from "../support/bytes.js";
import { failingWith } from "../support/language.js";

const KEEP_ALIVE_WITH_BODY: WriteOptions = { keepAlive: true, includeBody: true, acceptsChunked: true };
// Bem menor que um pedaço do corpo: qualquer escrita já enche a fila e faz write() devolver false.
const TINY_HIGH_WATER_MARK = 8;
const CHUNK_SIZE = 1024;
const CHUNK_COUNT = 100;
// O stream pode ter lido o pedaço que está sendo escrito e, no máximo, mais um adiantado.
const MAX_CHUNKS_READ_AHEAD = 2;
// Voltas do event loop para dar ao writer todas as chances de continuar lendo, se ele ignorasse o backpressure.
const EVENT_LOOP_TURNS = 20;

// Um destino que só consome o que recebe depois de release(): simula um cliente que parou de ler.
class GatedWritable extends Writable {
  readonly received: Buffer[] = [];
  private readonly waiting: Array<() => void> = [];
  private released = false;

  constructor() {
    super({ highWaterMark: TINY_HIGH_WATER_MARK });
  }

  override _write(chunk: Buffer, _encoding: BufferEncoding, callback: () => void): void {
    this.received.push(chunk);
    if (this.released) {
      callback();
      return;
    }
    this.waiting.push(callback);
  }

  release(): void {
    this.released = true;
    for (const callback of this.waiting.splice(0)) {
      callback();
    }
  }

  text(): string {
    return Buffer.concat(this.received).toString();
  }
}

describe("ResponseWriter", () => {
  it("escreve a cabeça e o corpo de texto", async () => {
    const socket = openGate();

    await new ResponseWriter(socket).writeResponse({ status: STATUS_CODE.OK, body: "olá" }, KEEP_ALIVE_WITH_BODY);

    expect(socket.text().endsWith(HEAD_TERMINATOR + "olá")).toBe(true);
  });

  // A cabeça foi lida em latin1, um caractere por byte; escrita em UTF-8, cada byte acima de 127 viraria dois.
  it("devolve um valor de cabeçalho com os mesmos bytes com que ele foi lido", async () => {
    const socket = openGate();
    const valueAsRead = Buffer.from("relatório.pdf").toString("latin1");
    const response: HttpResponse = { status: STATUS_CODE.OK, body: "", headers: new Map([["x-arquivo", valueAsRead]]) };

    await new ResponseWriter(socket).writeResponse(response, KEEP_ALIVE_WITH_BODY);

    expect(Buffer.concat(socket.received).includes(Buffer.from("x-arquivo: relatório.pdf"))).toBe(true);
  });

  it("escreve um corpo binário sem alterar nenhum byte", async () => {
    const socket = openGate();

    await new ResponseWriter(socket).writeResponse({ status: STATUS_CODE.OK, body: ALL_BYTE_VALUES }, KEEP_ALIVE_WITH_BODY);

    expect(bodyOf(socket).equals(ALL_BYTE_VALUES)).toBe(true);
  });

  it("omite o corpo e não abre o stream quando o corpo não é incluído", async () => {
    const socket = openGate();
    const open = vi.fn(() => Readable.from([Buffer.from("x")]));

    await new ResponseWriter(socket).writeResponse({ status: STATUS_CODE.OK, body: { length: 1, open } }, { ...KEEP_ALIVE_WITH_BODY, includeBody: false });

    expect(socket.text().endsWith(HEAD_TERMINATOR)).toBe(true);
    expect(open).not.toHaveBeenCalled();
  });

  it("encerra a escrita depois da resposta quando a conexão não continua", async () => {
    const socket = openGate();

    await new ResponseWriter(socket).writeResponse({ status: STATUS_CODE.OK, body: "ok" }, { ...KEEP_ALIVE_WITH_BODY, keepAlive: false });

    expect(socket.writableEnded).toBe(true);
  });

  it("encerra a escrita quando o fim do corpo é marcado pelo fechamento, mesmo com keep-alive", async () => {
    const socket = openGate();
    const body = { open: () => Readable.from([Buffer.from("frevo")]) };

    await new ResponseWriter(socket).writeResponse({ status: STATUS_CODE.OK, body }, { ...KEEP_ALIVE_WITH_BODY, acceptsChunked: false });

    expect(socket.text()).toContain("connection: close");
    expect(socket.writableEnded).toBe(true);
  });

  it("mantém a escrita aberta quando a conexão continua", async () => {
    const socket = openGate();

    await new ResponseWriter(socket).writeResponse({ status: STATUS_CODE.OK, body: "ok" }, KEEP_ALIVE_WITH_BODY);

    expect(socket.writableEnded).toBe(false);
  });

  describe("com corpo em stream", () => {
    it("envia todos os pedaços na ordem", async () => {
      const socket = openGate();
      const chunks = ["um ", "dois ", "três"].map((text) => Buffer.from(text));
      const body = { length: Buffer.concat(chunks).length, open: () => Readable.from(chunks) };

      await new ResponseWriter(socket).writeResponse({ status: STATUS_CODE.OK, body }, KEEP_ALIVE_WITH_BODY);

      expect(bodyOf(socket).toString()).toBe("um dois três");
    });

    it("não abre o stream de um corpo vazio", async () => {
      const open = vi.fn(() => Readable.from([]));

      await new ResponseWriter(openGate()).writeResponse({ status: STATUS_CODE.OK, body: { length: 0, open } }, KEEP_ALIVE_WITH_BODY);

      expect(open).not.toHaveBeenCalled();
    });

    it("para de ler o stream enquanto o destino não consome (backpressure)", async () => {
      const socket = new GatedWritable();
      const source = countingSource(CHUNK_COUNT, CHUNK_SIZE);
      const response: HttpResponse = { status: STATUS_CODE.OK, body: { length: CHUNK_COUNT * CHUNK_SIZE, open: () => source.stream } };

      const writing = new ResponseWriter(socket).writeResponse(response, KEEP_ALIVE_WITH_BODY);
      await spinEventLoop();

      expect(source.chunksRead()).toBeLessThanOrEqual(MAX_CHUNKS_READ_AHEAD);

      socket.release();
      await writing;
      expect(source.chunksRead()).toBe(CHUNK_COUNT);
      expect(bodyOf(socket)).toHaveLength(CHUNK_COUNT * CHUNK_SIZE);
    });

    it("falha quando o stream entrega menos bytes que o Content-Length anunciado", async () => {
      const body = { length: 10, open: () => Readable.from([Buffer.from("12345")]) };

      await expect(new ResponseWriter(openGate()).writeResponse({ status: STATUS_CODE.OK, body }, KEEP_ALIVE_WITH_BODY)).rejects.toMatchObject(
        failingWith("anunciou 10"),
      );
    });

    it("libera a fonte do corpo que não é enviado", async () => {
      const discard = vi.fn();
      const body = { length: 1, open: () => Readable.from([Buffer.from("x")]), discard };

      await new ResponseWriter(openGate()).writeResponse({ status: STATUS_CODE.OK, body }, { ...KEEP_ALIVE_WITH_BODY, includeBody: false });

      expect(discard).toHaveBeenCalled();
    });

    it("libera a fonte do corpo, interrompendo a escrita, quando o destino fecha enquanto o corpo está em silêncio", async () => {
      const socket = openGate();
      const silent = new PassThrough();
      const response: HttpResponse = { status: STATUS_CODE.OK, body: { open: () => silent, discard: () => silent.destroy() } };

      const writing = new ResponseWriter(socket).writeResponse(response, KEEP_ALIVE_WITH_BODY);
      await spinEventLoop();
      socket.destroy();

      await expect(writing).rejects.toMatchObject(failingWith("A conexão foi fechada antes de o corpo terminar de ser enviado"));
      expect(silent.destroyed).toBe(true);
    });

    it("falha, em vez de esperar para sempre, quando o destino fecha antes de liberar espaço", async () => {
      const socket = new GatedWritable();
      const source = countingSource(CHUNK_COUNT, CHUNK_SIZE);
      const response: HttpResponse = { status: STATUS_CODE.OK, body: { length: CHUNK_COUNT * CHUNK_SIZE, open: () => source.stream } };

      const writing = new ResponseWriter(socket).writeResponse(response, KEEP_ALIVE_WITH_BODY);
      await spinEventLoop();
      socket.destroy();

      await expect(writing).rejects.toMatchObject(failingWith("fechada"));
    });
  });

  it("dispensa as respostas provisórias enquanto o cliente não lê, para não as acumular na memória", () => {
    const socket = new GatedWritable();
    const writer = new ResponseWriter(socket);
    writer.writeInterimResponse({ status: 103 });
    const queuedBytes = socket.writableLength;

    writer.writeInterimResponse({ status: 103 });

    expect(socket.writableLength).toBe(queuedBytes);
  });
});

function openGate(): GatedWritable {
  const socket = new GatedWritable();
  socket.release();
  return socket;
}

function bodyOf(socket: GatedWritable): Buffer {
  const all = Buffer.concat(socket.received);
  return all.subarray(all.indexOf(HEAD_TERMINATOR) + HEAD_TERMINATOR.length);
}

// Um stream que gera os pedaços sob demanda e conta quantos já foram pedidos.
function countingSource(chunkCount: number, chunkSize: number): { stream: Readable; chunksRead: () => number } {
  let produced = 0;
  const stream = new Readable({
    highWaterMark: 1,
    read() {
      this.push(produced < chunkCount ? Buffer.alloc(chunkSize, produced++) : null);
    },
  });

  return { stream, chunksRead: () => produced };
}

async function spinEventLoop(): Promise<void> {
  for (let turn = 0; turn < EVENT_LOOP_TURNS; turn++) {
    await nextTurn();
  }
}
