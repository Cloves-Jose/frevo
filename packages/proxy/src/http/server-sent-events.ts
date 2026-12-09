import { LF } from "./constants.js";

// WHATWG HTML §9.2: o formato text/event-stream. Cada evento é um bloco de linhas "campo: valor", terminado por uma
// linha vazia; o navegador o entrega ao EventSource e guarda o id, que reenvia no Last-Event-ID ao reconectar.
export const EVENT_STREAM_CONTENT_TYPE = "text/event-stream; charset=utf-8";

export interface ServerSentEvent {
    id: string;
    event: string;
    data: string;
}

const FIELD_SEPARATOR = ": ";
const FIELD = { ID: "id", EVENT: "event", DATA: "data" } as const;

// Um dado com várias linhas vai em várias linhas "data", que o navegador junta de volta com quebras de linha.
export function serializeServerSentEvent({ id, event, data }: ServerSentEvent): string {
    const lines = [serializeField(FIELD.ID, id), serializeField(FIELD.EVENT, event), ...data.split(LF).map((line) => serializeField(FIELD.DATA, line))];
    return lines.join(LF) + LF + LF;
}

function serializeField(name: string, value: string): string {
    return name + FIELD_SEPARATOR + value;
}
