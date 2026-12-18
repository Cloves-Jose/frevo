import { describe, expect, it } from "vitest";
import type { OutgoingRequest } from "../../src/http/outgoing-request.js";
import { createPathReplacer, createPrefixStripper, KEEP_PATH } from "../../src/proxy/path-rewrite.js";
import { saying } from "../support/language.js";
import { stripperOf } from "../support/path-rewrite.js";

describe("KEEP_PATH", () => {
  it("não tem prefixo removido", () => {
    expect(KEEP_PATH.strippedPrefix).toBeUndefined();
  });

  it("devolve a requisição sem mudança", () => {
    const request = requestTo("/api/users");

    expect(KEEP_PATH(request)).toBe(request);
  });
});

describe("createPrefixStripper", () => {
  it.each([
    { target: "/api/users", expected: "/users" },
    { target: "/api/users/42/posts", expected: "/users/42/posts" },
    { target: "/api/users?page=2", expected: "/users?page=2" },
    { target: "/api", expected: "/" },
    { target: "/api/", expected: "/" },
    { target: "/api?page=2", expected: "/?page=2" },
  ])("reescreve $target como $expected", ({ target, expected }) => {
    expect(stripperOf("/api")(requestTo(target)).target).toBe(expected);
  });

  it.each(["/apis", "/v1/api/users", "/API/users", "/"])("deixa %s como está, pois não começa com o segmento /api", (target) => {
    expect(stripperOf("/api")(requestTo(target)).target).toBe(target);
  });

  it("remove um prefixo de vários segmentos", () => {
    expect(stripperOf("/api/v1")(requestTo("/api/v1/users")).target).toBe("/users");
  });

  it("guarda o prefixo removido, sem a barra final, para a configuração mostrada no painel", () => {
    expect(stripperOf("/api/").strippedPrefix).toBe("/api");
  });

  it("aceita o prefixo com barra final", () => {
    expect(stripperOf("/api/")(requestTo("/api/users")).target).toBe("/users");
  });

  it("conta ao backend, em X-Forwarded-Prefix, o prefixo removido", () => {
    expect(stripperOf("/api/")(requestTo("/api/users")).headers.get("x-forwarded-prefix")).toBe("/api");
  });

  it("não anuncia prefixo quando a requisição não o tinha", () => {
    expect(stripperOf("/api")(requestTo("/health")).headers.has("x-forwarded-prefix")).toBe(false);
  });

  it("mantém método, corpo e os demais cabeçalhos", () => {
    const request: OutgoingRequest = { ...requestTo("/api/users"), method: "POST", body: Buffer.from("{}") };

    expect(stripperOf("/api")(request)).toMatchObject({
      method: "POST",
      body: Buffer.from("{}"),
      headers: new Map([["host", "localhost:8080"], ["x-forwarded-prefix", "/api"]]),
    });
  });

  it.each([
    { scenario: "sem a barra inicial", text: "api" },
    { scenario: "só a barra", text: "/" },
    { scenario: "com query", text: "/api?x=1" },
    { scenario: "com barra dupla", text: "/api//v1" },
    { scenario: "com espaço", text: "/minha api" },
  ])("recusa um prefixo $scenario", ({ text }) => {
    expect(createPrefixStripper(text)).toMatchObject({ ok: false, error: saying("Use um caminho como /api") });
  });
});

describe("createPathReplacer", () => {
  it.each([
    { from: "/api", to: "/v1", target: "/api/users?page=2", expected: "/v1/users?page=2" },
    { from: "/api", to: "/v1", target: "/api", expected: "/v1" },
    { from: "/api", to: "/", target: "/api/users", expected: "/users" },
    { from: "/", to: "/v1", target: "/users", expected: "/v1/users" },
    { from: "/", to: "/v1", target: "/", expected: "/v1/" },
    { from: "/", to: "/v1", target: "*", expected: "*" },
  ])("com $from → $to, reescreve $target como $expected", ({ from, to, target, expected }) => {
    expect(createPathReplacer({ from, to })(requestTo(target)).target).toBe(expected);
  });

  it("anuncia o prefixo ao backend quando só o remove", () => {
    expect(createPathReplacer({ from: "/api", to: "/" })(requestTo("/api/users")).headers.get("x-forwarded-prefix")).toBe("/api");
  });

  it("não anuncia o prefixo quando põe outro no lugar", () => {
    expect(createPathReplacer({ from: "/api", to: "/v1" })(requestTo("/api/users")).headers.has("x-forwarded-prefix")).toBe(false);
  });
});

function requestTo(target: string): OutgoingRequest {
  return { method: "GET", target, headers: new Map([["host", "localhost:8080"]]), body: Buffer.alloc(0) };
}
