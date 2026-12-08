import { describe, expect, it } from "vitest";
import { describeForwarding } from "../../src/proxy/forwarding-fields.js";
import { buildRequest } from "../support/http-request.js";

const FROM_LOCALHOST = buildRequest({ headers: { host: "localhost:8080" } });

describe("describeForwarding", () => {
  it.each([
    { scenario: "um endereço IPv4", remoteAddress: "192.0.2.10", expected: "192.0.2.10" },
    { scenario: "um endereço IPv6", remoteAddress: "2001:db8::1", expected: "2001:db8::1" },
    { scenario: "um IPv4 mapeado em IPv6, sem o prefixo", remoteAddress: "::ffff:127.0.0.1", expected: "127.0.0.1" },
    { scenario: "o loopback IPv6, que não é um IPv4 mapeado", remoteAddress: "::1", expected: "::1" },
  ])("identifica o cliente por $scenario", ({ remoteAddress, expected }) => {
    expect(describeForwarding(FROM_LOCALHOST, { remoteAddress }).get("x-forwarded-for")).toBe(expected);
  });

  it("acrescenta o cliente ao fim da lista dos proxies anteriores", () => {
    const request = buildRequest({ headers: { host: "localhost", "x-forwarded-for": "203.0.113.7, 198.51.100.2" } });

    expect(describeForwarding(request, { remoteAddress: "192.0.2.10" }).get("x-forwarded-for")).toBe("203.0.113.7, 198.51.100.2, 192.0.2.10");
  });

  it("informa que o cliente chegou por HTTP", () => {
    expect(describeForwarding(FROM_LOCALHOST, { remoteAddress: "192.0.2.10" }).get("x-forwarded-proto")).toBe("http");
  });

  it("informa o host que o cliente pediu", () => {
    expect(describeForwarding(FROM_LOCALHOST, { remoteAddress: "192.0.2.10" }).get("x-forwarded-host")).toBe("localhost:8080");
  });

  it("omite o host quando o cliente HTTP/1.0 não informou um", () => {
    expect(describeForwarding(buildRequest({ version: "HTTP/1.0" }), { remoteAddress: "192.0.2.10" }).has("x-forwarded-host")).toBe(false);
  });
});
