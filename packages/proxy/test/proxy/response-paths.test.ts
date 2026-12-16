import { RESPONSE_ORIGIN } from "@frevo/events";
import { describe, expect, it } from "vitest";
import type { FieldValue } from "../../src/http/fields.js";
import type { PathMapping } from "../../src/proxy/path-mapping.js";
import { restoreResponsePaths } from "../../src/proxy/response-paths.js";
import { buildRequest } from "../support/http-request.js";

const REPLACED: PathMapping = { from: "/api", to: "/v1" };
const REMOVED: PathMapping = { from: "/api", to: "/" };
const ADDED: PathMapping = { from: "/", to: "/v1" };

// O campo como o cliente o recebe, quando o backend em localhost:3000 responde com o valor dado.
async function fieldSeenByClient(mapping: PathMapping, name: string, value: FieldValue): Promise<FieldValue | undefined> {
  const report = { origin: RESPONSE_ORIGIN.BACKEND, backend: "localhost:3000" };
  const handle = restoreResponsePaths(async () => ({ status: 302, headers: new Map([[name, value]]), body: "", report }), mapping);
  const response = await handle(buildRequest({ headers: { host: "localhost:8080" } }), { remoteAddress: "192.0.2.7", receiveMs: 0 });
  return response.headers?.get(name);
}

describe("restoreResponsePaths no Location", () => {
  it.each([
    { scenario: "o prefixo do backend pelo da rota", mapping: REPLACED, location: "/v1/login?next=%2F", expected: "/api/login?next=%2F" },
    { scenario: "o prefixo seguido de um fragmento", mapping: REPLACED, location: "/v1#topo", expected: "/api#topo" },
    { scenario: "o prefixo removido de volta", mapping: REMOVED, location: "/login", expected: "/api/login" },
    { scenario: "a raiz da rota com o prefixo removido", mapping: REMOVED, location: "/", expected: "/api/" },
    { scenario: "o prefixo acrescentado, tirando-o", mapping: ADDED, location: "/v1/login", expected: "/login" },
    { scenario: "a URL com o Host do cliente, mantendo a origem", mapping: REPLACED, location: "http://LOCALHOST:8080/v1/login", expected: "http://LOCALHOST:8080/api/login" },
    { scenario: "a URL com o endereço do backend, só pelo caminho", mapping: REPLACED, location: "http://localhost:3000/v1/login", expected: "/api/login" },
    { scenario: "a URL do backend sem caminho", mapping: REMOVED, location: "http://localhost:3000", expected: "/api/" },
  ])("troca $scenario", async ({ mapping, location, expected }) => {
    expect(await fieldSeenByClient(mapping, "location", location)).toBe(expected);
  });

  it.each([
    { scenario: "outro site", mapping: REMOVED, location: "https://exemplo.com/login" },
    { scenario: "outro site sem o esquema", mapping: REMOVED, location: "//exemplo.com/login" },
    { scenario: "um caminho fora do prefixo do backend", mapping: REPLACED, location: "/v10/login" },
    { scenario: "um caminho relativo", mapping: REMOVED, location: "login" },
    { scenario: "o caminho de um backend que já leu o X-Forwarded-Prefix", mapping: REMOVED, location: "/api/login" },
  ])("mantém $scenario", async ({ mapping, location }) => {
    expect(await fieldSeenByClient(mapping, "location", location)).toBe(location);
  });

  it.each(["/v1//exemplo.com", "/v1/\\exemplo.com", "http://localhost:3000/v1//exemplo.com"])("não transforma %s num redirecionamento para outro site", async (location) => {
    expect(await fieldSeenByClient(ADDED, "location", location)).toBe("/exemplo.com");
  });
});

describe("restoreResponsePaths no Set-Cookie", () => {
  it.each([
    { scenario: "troca o Path do prefixo", mapping: REPLACED, cookie: "sid=1; Path=/v1/admin; HttpOnly", expected: "sid=1; Path=/api/admin; HttpOnly" },
    { scenario: "reconhece o atributo sem diferenciar maiúsculas", mapping: REPLACED, cookie: "sid=1;path=/v1", expected: "sid=1;path=/api" },
    { scenario: "acrescenta o prefixo removido", mapping: REMOVED, cookie: "sid=1; Path=/admin", expected: "sid=1; Path=/api/admin" },
    { scenario: "mantém o Path=/, que já vale para a rota", mapping: REMOVED, cookie: "sid=1; Path=/", expected: "sid=1; Path=/" },
    { scenario: "mantém um cookie sem Path", mapping: REPLACED, cookie: "path=/v1; Secure", expected: "path=/v1; Secure" },
  ])("$scenario", async ({ mapping, cookie, expected }) => {
    expect(await fieldSeenByClient(mapping, "set-cookie", cookie)).toBe(expected);
  });

  it("troca cada cookie da resposta", async () => {
    expect(await fieldSeenByClient(REPLACED, "set-cookie", ["a=1; Path=/v1", "b=2; Path=/v1"])).toEqual(["a=1; Path=/api", "b=2; Path=/api"]);
  });
});
