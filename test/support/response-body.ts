import { hasKnownLength, isInMemoryBody, type ResponseBody, type StreamedBody } from "../../src/http/response.js";

export function expectStreamedBody(body: ResponseBody): StreamedBody {
  if (isInMemoryBody(body) || !hasKnownLength(body)) {
    throw new Error("Esperava um corpo em stream com tamanho conhecido");
  }
  return body;
}

export async function readStreamedBody(body: ResponseBody): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of expectStreamedBody(body).open() as AsyncIterable<Buffer>) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
