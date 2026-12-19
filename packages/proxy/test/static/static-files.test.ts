import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { HttpResponse } from "../../src/http/response.js";
import type { RouteHandler } from "../../src/http/routing.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { findFileInside, serveStaticFiles } from "../../src/static/static-files.js";
import { ALL_BYTE_VALUES } from "../support/bytes.js";
import { buildRequest, expectDecoded } from "../support/http-request.js";
import { TEST_LOCALE } from "../support/language.js";
import { expectStreamedBody, readStreamedBody } from "../support/response-body.js";

const MOUNT_PATH = "/static";
const NO_PARAMS = new Map<string, string>();

// <temporário>/
// ├── secret.txt           fora da pasta pública: nenhum caminho pode alcançá-lo
// ├── outside/secret.txt   alvo da junction
// └── public/
//     ├── index.html, data.bin, empty.txt, ..config
//     ├── css/site.css
//     └── escape/ → ../outside   (junction: link de diretório que não exige administrador no Windows)
let baseDirectory: string;
let serve: RouteHandler;

beforeAll(async () => {
  baseDirectory = await mkdtemp(path.join(os.tmpdir(), "frevo-static-"));
  const publicDirectory = path.join(baseDirectory, "public");
  await createFixtureTree(publicDirectory);
  serve = serveStaticFiles({ rootDirectory: publicDirectory, mountPath: MOUNT_PATH, locale: TEST_LOCALE });
});

afterAll(async () => {
  await rm(baseDirectory, { recursive: true, force: true });
});

describe("serveStaticFiles", () => {
  describe("com arquivo existente dentro da pasta pública", () => {
    it("serve o conteúdo do arquivo", async () => {
      const response = await fetchFile("/static/index.html");

      expect(response.status).toBe(STATUS_CODE.OK);
      expect((await readStreamedBody(response.body)).toString()).toBe("<h1>oi</h1>");
    });

    it("informa o Content-Type pela extensão do arquivo", async () => {
      expect((await fetchFile("/static/index.html")).headers?.get("content-type")).toBe("text/html; charset=utf-8");
    });

    it("proíbe o navegador de adivinhar outro tipo pelo conteúdo (nosniff)", async () => {
      expect((await fetchFile("/static/index.html")).headers?.get("x-content-type-options")).toBe("nosniff");
    });

    it("serve arquivo em subpasta", async () => {
      expect((await readStreamedBody((await fetchFile("/static/css/site.css")).body)).toString()).toBe("h1 {}");
    });

    it("serve bytes binários sem alterá-los", async () => {
      expect((await readStreamedBody((await fetchFile("/static/data.bin")).body)).equals(ALL_BYTE_VALUES)).toBe(true);
    });

    it("anuncia o tamanho do arquivo sem precisar lê-lo", async () => {
      expect(expectStreamedBody((await fetchFile("/static/data.bin")).body).length).toBe(ALL_BYTE_VALUES.length);
    });

    it("serve arquivo vazio com tamanho zero", async () => {
      expect(expectStreamedBody((await fetchFile("/static/empty.txt")).body).length).toBe(0);
    });

    it("serve arquivo cujo nome começa com dois pontos, sem confundi-lo com a pasta-mãe", async () => {
      expect((await fetchFile("/static/..config")).status).toBe(STATUS_CODE.OK);
    });

    it("resolve .. que continua dentro da pasta pública", async () => {
      expect((await fetchFile("/static/css/../index.html")).status).toBe(STATUS_CODE.OK);
    });
  });

  describe("sem arquivo para servir", () => {
    it.each([
      { scenario: "arquivo inexistente", target: "/static/nada.txt" },
      { scenario: "pasta", target: "/static/css" },
      { scenario: "a própria pasta pública", target: "/static/" },
      { scenario: "barra no fim de um arquivo", target: "/static/index.html/" },
      { scenario: "segmento vazio no meio", target: "/static//index.html" },
      { scenario: "arquivo usado como se fosse pasta", target: "/static/index.html/x" },
    ])("responde 404 para $scenario", async ({ target }) => {
      expect((await fetchFile(target)).status).toBe(STATUS_CODE.NOT_FOUND);
    });

    it("não encontra nada quando a própria pasta pública não existe", async () => {
      expect(await findFileInside(path.join(baseDirectory, "never-built"), ["index.html"])).toBeUndefined();
    });
  });

  describe("contra path traversal, com o arquivo-alvo existindo fora da pasta pública", () => {
    it.each([
      { scenario: ".. direto", target: "/static/../secret.txt" },
      { scenario: "/ codificada", target: "/static/..%2Fsecret.txt" },
      { scenario: "ponto codificado", target: "/static/%2e%2e/secret.txt" },
      { scenario: "barra invertida codificada, separador no Windows", target: "/static/..%5Csecret.txt" },
      { scenario: "vários níveis a partir de uma subpasta", target: "/static/css/..%2F..%2Fsecret.txt" },
      { scenario: "caminho absoluto codificado", target: `/static/${encodeURIComponent(path.join(os.tmpdir(), "x"))}` },
      { scenario: "byte NUL", target: "/static/index.html%00.png" },
      { scenario: "link que aponta para fora", target: "/static/escape/secret.txt" },
    ])("responde 404 para $scenario", async ({ target }) => {
      const response = await fetchFile(target);

      expect(response.status).toBe(STATUS_CODE.NOT_FOUND);
      expect(response.body).not.toContain("segredo");
    });
  });
});

async function createFixtureTree(publicDirectory: string): Promise<void> {
  const outsideDirectory = path.join(baseDirectory, "outside");
  await mkdir(path.join(publicDirectory, "css"), { recursive: true });
  await mkdir(outsideDirectory);
  await writeFile(path.join(baseDirectory, "secret.txt"), "segredo");
  await writeFile(path.join(outsideDirectory, "secret.txt"), "segredo");
  await writeFile(path.join(publicDirectory, "index.html"), "<h1>oi</h1>");
  await writeFile(path.join(publicDirectory, "css", "site.css"), "h1 {}");
  await writeFile(path.join(publicDirectory, "data.bin"), ALL_BYTE_VALUES);
  await writeFile(path.join(publicDirectory, "empty.txt"), "");
  await writeFile(path.join(publicDirectory, "..config"), "config");
  await symlink(outsideDirectory, path.join(publicDirectory, "escape"), "junction");
}

async function fetchFile(target: string): Promise<HttpResponse> {
  const request = buildRequest({ target });
  return serve({ ...request, pathSegments: expectDecoded(request.path) }, NO_PARAMS);
}
