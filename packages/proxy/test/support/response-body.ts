import {
  hasKnownLength,
  isInMemoryBody,
  type OpenEndedBody,
  type ResponseBody,
  type StreamedBody,
} from "../../src/http/response.js";

export function expectStreamedBody(body: ResponseBody): StreamedBody {
  if (isInMemoryBody(body) || !hasKnownLength(body)) {
    throw new Error("Esperava um corpo em stream com tamanho conhecido");
  }
  return body;
}

export function expectOpenEndedBody(body: ResponseBody): OpenEndedBody {
  if (isInMemoryBody(body) || hasKnownLength(body)) {
    throw new Error("Esperava um corpo em stream sem tamanho conhecido");
  }
  return body;
}

export async function readStreamedBody(body: ResponseBody): Promise<Buffer> {
  return readBodyStream(expectStreamedBody(body));
}

// Lê até o fim o stream de um corpo, com tamanho conhecido ou não; falha se o stream falhar.
export async function readBodyStream(body: ResponseBody): Promise<Buffer> {
  if (isInMemoryBody(body)) {
    throw new Error("Esperava um corpo em stream");
  }

  const chunks: Buffer[] = [];
  for await (const chunk of body.open() as AsyncIterable<Buffer>) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
