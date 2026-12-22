import { describe, expect, it } from "vitest";
import { isReplayable, MAX_REPLAY_BODY_BYTES, RequestArchive } from "../../src/traffic/request-archive.js";
import { buildRequest } from "../support/http-request.js";

const ORDER = buildRequest({ method: "POST", target: "/orders", headers: { host: "localhost:8080" }, body: '{"item":1}' });
const WEBSOCKET = buildRequest({ target: "/socket", headers: { host: "localhost:8080", connection: "Upgrade", upgrade: "websocket" } });

describe("isReplayable", () => {
  it("aceita uma requisição comum, com corpo", () => {
    expect(isReplayable(ORDER)).toBe(true);
  });

  it("aceita um corpo do tamanho do limite", () => {
    expect(isReplayable(buildRequest({ method: "POST", body: "a".repeat(MAX_REPLAY_BODY_BYTES) }))).toBe(true);
  });

  it("recusa um corpo maior que o limite", () => {
    expect(isReplayable(buildRequest({ method: "POST", body: "a".repeat(MAX_REPLAY_BODY_BYTES + 1) }))).toBe(false);
  });

  it("recusa o pedido de um WebSocket", () => {
    expect(isReplayable(WEBSOCKET)).toBe(false);
  });
});

describe("RequestArchive", () => {
  it("devolve a requisição guardada pelo id da troca", () => {
    const archive = new RequestArchive();

    archive.keep("1", ORDER);

    expect(archive.find("1")).toMatchObject({ method: "POST", target: "/orders", body: Buffer.from('{"item":1}') });
  });

  it("não conhece uma troca que não guardou", () => {
    expect(new RequestArchive().find("1")).toBeUndefined();
  });

  it("descarta a mais antiga quando passa da capacidade", () => {
    const archive = new RequestArchive(2);

    ["1", "2", "3"].forEach((id) => archive.keep(id, ORDER));

    expect([archive.find("1"), archive.find("2"), archive.find("3")].map((request) => request !== undefined)).toEqual([false, true, true]);
  });

  it("guarda uma cópia do corpo, que não muda com o buffer da conexão", () => {
    const archive = new RequestArchive();
    const received = Buffer.from("abc");

    archive.keep("1", { ...ORDER, body: received });
    received.write("xyz");

    expect(archive.find("1")?.body.toString()).toBe("abc");
  });
});
