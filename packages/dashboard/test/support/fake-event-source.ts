import type { EventSourceLike } from "../../src/shared/api";

// WHATWG HTML §9.2.2: os estados do EventSource.
const CONNECTING = 0;
const OPEN = 1;
const CLOSED = 2;

// Um EventSource que o teste conduz: abre, entrega eventos, cai e desiste quando o teste manda.
export class FakeEventSource extends EventTarget implements EventSourceLike {
  readyState = CONNECTING;
  closed = false;

  constructor(readonly url: string) {
    super();
  }

  open(): void {
    this.readyState = OPEN;
    this.dispatchEvent(new Event("open"));
  }

  emit(name: string, data: unknown, id = ""): void {
    this.dispatchEvent(new MessageEvent(name, { data: JSON.stringify(data), lastEventId: id }));
  }

  // A conexão caiu, e o EventSource vai tentar de novo sozinho.
  interrupt(): void {
    this.readyState = CONNECTING;
    this.dispatchEvent(new Event("error"));
  }

  // O EventSource desistiu: uma resposta que não era um stream, por exemplo.
  giveUp(): void {
    this.readyState = CLOSED;
    this.dispatchEvent(new Event("error"));
  }

  close(): void {
    this.readyState = CLOSED;
    this.closed = true;
  }
}

// Guarda cada EventSource aberto, na ordem, para o teste conduzir o mais recente.
export class EventSources {
  readonly opened: FakeEventSource[] = [];

  readonly open = (url: string): FakeEventSource => {
    const source = new FakeEventSource(url);
    this.opened.push(source);
    return source;
  };

  latest(): FakeEventSource {
    const source = this.opened.at(-1);
    if (source === undefined) {
      throw new Error("Nenhum EventSource foi aberto");
    }
    return source;
  }
}
