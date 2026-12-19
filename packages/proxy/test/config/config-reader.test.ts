import { describe, expect, it } from "vitest";
import { readConfig } from "../../src/config/config-reader.js";
import { saying } from "../support/language.js";

describe("readConfig", () => {
  it("aceita os números como texto, e ignora a opção com undefined", () => {
    expect(readConfig({ targets: [3000], port: 9000, timeout: undefined })).toMatchObject({
      value: { general: { routes: [{ prefix: "/", backends: [{ host: "localhost", port: 3000 }] }], port: 9000 } },
    });
  });

  it.each([false, "false"])("lê o reuseConnections desligado, escrito como %j", (reuseConnections) => {
    expect(readConfig({ reuseConnections })).toMatchObject({ value: { general: { reuseConnections: false } } });
  });

  it("lê as rotas com o prefixo sem a barra final, na ordem em que foram escritas", () => {
    const routes = { "/api/": { targets: [3000], balance: "least-connections" }, "/": { targets: ["web:80"] } };

    expect(readConfig({ routes })).toMatchObject({
      value: {
        general: {
          routes: [
            { prefix: "/api", backends: [{ host: "localhost", port: 3000 }], strategy: "least-connections" },
            { prefix: "/", backends: [{ host: "web", port: 80 }] },
          ],
        },
      },
    });
  });

  it.each([
    { scenario: "um conteúdo que não é objeto", content: ["3000"], message: "precisa ser um objeto com as opções" },
    { scenario: "uma opção desconhecida, listando as que existem", content: { target: "3000" }, message: 'Opção desconhecida: "target". As opções são: targets' },
    { scenario: "um valor inválido, com o nome da opção", content: { timeout: "30" }, message: 'timeout: Duração inválida: "30"' },
    { scenario: "um valor de outro tipo", content: { port: true }, message: "port: precisa ser um texto ou um número" },
    { scenario: "um reuseConnections que não é true nem false", content: { reuseConnections: 0 }, message: "reuseConnections: precisa ser true ou false" },
    { scenario: "targets fora de uma lista", content: { targets: "3000" }, message: "targets: precisa ser uma lista" },
    { scenario: "uma lista de backends vazia", content: { targets: [] }, message: "targets: Informe pelo menos um backend" },
    { scenario: "routes fora de um objeto", content: { routes: [] }, message: "routes: precisa ser um objeto, com uma rota em cada prefixo" },
    { scenario: "routes sem nenhuma rota", content: { routes: {} }, message: "routes: Informe pelo menos uma rota" },
    { scenario: "uma rota que não é objeto", content: { routes: { "/api": "3000" } }, message: 'routes: rota "/api": precisa ser um objeto' },
    { scenario: "uma rota sem targets", content: { routes: { "/api": {} } }, message: 'rota "/api": targets: Informe pelo menos um backend' },
    { scenario: "uma rota com uma opção que é geral", content: { routes: { "/api": { targets: [3000], timeout: "1s" } } }, message: 'rota "/api": Opção desconhecida: "timeout". As opções são: targets, balance, rewriteTo' },
    { scenario: "uma estratégia desconhecida na rota", content: { routes: { "/api": { targets: [3000], balance: "x" } } }, message: 'rota "/api": balance: Estratégia' },
    { scenario: "um rewriteTo que não é um caminho", content: { routes: { "/api": { targets: [3000], rewriteTo: "v1" } } }, message: 'rota "/api": rewriteTo: Prefixo inválido: "v1"' },
    { scenario: "um prefixo sem a barra inicial", content: { routes: { api: { targets: [3000] } } }, message: 'rota "api": Prefixo inválido' },
    { scenario: "a mesma rota com e sem a barra final", content: { routes: { "/api": { targets: [3000] }, "/api/": { targets: [3001] } } }, message: 'A rota "/api" aparece mais de uma vez' },
    { scenario: "profiles fora de um objeto", content: { profiles: [] }, message: "profiles: precisa ser um objeto" },
    { scenario: "um perfil que não é objeto", content: { profiles: { lento: "2m" } }, message: 'perfil "lento": precisa ser um objeto' },
    { scenario: "um perfil dentro de outro", content: { profiles: { a: { profiles: {} } } }, message: 'perfil "a": Opção desconhecida: "profiles"' },
    { scenario: "um erro num perfil que ninguém escolheu", content: { profiles: { lento: { chaos: "x" } } }, message: 'perfil "lento": chaos: ' },
    { scenario: "um corpo acima do máximo", content: { maxBody: "51mb" }, message: "O máximo é 50mb" },
  ])("recusa $scenario", ({ content, message }) => {
    expect(readConfig(content)).toEqual({ ok: false, error: saying(message) });
  });
});
