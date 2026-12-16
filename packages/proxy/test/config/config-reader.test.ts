import { describe, expect, it } from "vitest";
import { readConfig } from "../../src/config/config-reader.js";

describe("readConfig", () => {
  it("aceita os números como texto, e ignora a opção com undefined", () => {
    expect(readConfig({ targets: [3000], port: 9000, timeout: undefined })).toMatchObject({
      value: { general: { targets: [{ host: "localhost", port: 3000 }], port: 9000 } },
    });
  });

  it.each([
    { scenario: "um conteúdo que não é objeto", content: ["3000"], message: "precisa ser um objeto com as opções" },
    { scenario: "uma opção desconhecida, listando as que existem", content: { target: "3000" }, message: 'Opção desconhecida: "target". As opções são: targets' },
    { scenario: "um valor inválido, com o nome da opção", content: { timeout: "30" }, message: 'timeout: Duração inválida: "30"' },
    { scenario: "um valor de outro tipo", content: { port: true }, message: "port: precisa ser um texto ou um número" },
    { scenario: "targets fora de uma lista", content: { targets: "3000" }, message: "targets: precisa ser uma lista" },
    { scenario: "uma lista de backends vazia", content: { targets: [] }, message: "targets: Informe pelo menos um backend" },
    { scenario: "profiles fora de um objeto", content: { profiles: [] }, message: "profiles: precisa ser um objeto" },
    { scenario: "um perfil que não é objeto", content: { profiles: { lento: "2m" } }, message: 'perfil "lento": precisa ser um objeto' },
    { scenario: "um perfil dentro de outro", content: { profiles: { a: { profiles: {} } } }, message: 'perfil "a": Opção desconhecida: "profiles"' },
    { scenario: "um erro num perfil que ninguém escolheu", content: { profiles: { lento: { chaos: "x" } } }, message: 'perfil "lento": chaos: ' },
    { scenario: "um corpo acima do máximo", content: { maxBody: "51mb" }, message: "O máximo é 50mb" },
  ])("recusa $scenario", ({ content, message }) => {
    expect(readConfig(content)).toEqual({ ok: false, error: expect.stringContaining(message) });
  });
});
