import { describe, expect, it } from "vitest";
import { buildForwardedRequest } from "../../src/proxy/forwarded-request.js";
import { buildRequest } from "../support/http-request.js";

const BACKEND = { host: "localhost", port: 3000 };

describe("buildForwardedRequest", () => {
  it("mantém método, alvo e corpo", () => {
    const request = buildRequest({ method: "POST", target: "/api/itens?pagina=2", body: "{}", headers: { host: "app.test" } });

    expect(buildForwardedRequest(request, BACKEND)).toMatchObject({ method: "POST", target: "/api/itens?pagina=2", body: Buffer.from("{}") });
  });

  it("mantém o Host do cliente", () => {
    const request = buildRequest({ headers: { host: "localhost:8080" } });

    expect(buildForwardedRequest(request, BACKEND).headers.get("host")).toBe("localhost:8080");
  });

  it("usa o endereço do backend como Host quando o cliente HTTP/1.0 não enviou um", () => {
    expect(buildForwardedRequest(buildRequest({ version: "HTTP/1.0" }), BACKEND).headers.get("host")).toBe("localhost:3000");
  });

  it("pede ao backend que feche a conexão depois de responder", () => {
    const request = buildRequest({ headers: { host: "localhost", connection: "keep-alive" } });

    expect(buildForwardedRequest(request, BACKEND).headers.get("connection")).toBe("close");
  });

  it("não repassa os campos de salto nem o Expect", () => {
    const headers = { host: "localhost", connection: "x-salto", "x-salto": "1", "keep-alive": "timeout=5", expect: "100-continue", accept: "*/*" };

    expect([...buildForwardedRequest(buildRequest({ headers }), BACKEND).headers.keys()].sort()).toEqual(["accept", "connection", "host"]);
  });
});
