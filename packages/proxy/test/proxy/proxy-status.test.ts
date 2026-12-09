import { PROXY_ERROR } from "@frevo/events";
import { describe, expect, it } from "vitest";
import type { BackendAddress } from "../../src/proxy/backend-address.js";
import {
  appendProxyStatus,
  serializeGeneratedStatus,
  serializeRelayedStatus,
} from "../../src/proxy/proxy-status.js";

const BACKEND: BackendAddress = { host: "localhost", port: 3000 };
const MEMBER = "frevo; received-status=200";

describe("serializeGeneratedStatus", () => {
  it("identifica o frevo e o tipo do erro", () => {
    expect(serializeGeneratedStatus({ error: PROXY_ERROR.HTTP_REQUEST_DENIED })).toBe("frevo; error=http_request_denied");
  });

  it("diz qual backend falhou, como string dos Structured Fields", () => {
    expect(serializeGeneratedStatus({ error: PROXY_ERROR.CONNECTION_REFUSED, nextHop: BACKEND })).toBe(
      'frevo; error=connection_refused; next-hop="localhost:3000"',
    );
  });

  it("escapa as aspas e a barra invertida dentro da string", () => {
    const strange: BackendAddress = { host: 'a"b\\c', port: 1 };

    expect(serializeGeneratedStatus({ error: PROXY_ERROR.DNS_ERROR, nextHop: strange })).toBe(
      'frevo; error=dns_error; next-hop="a\\"b\\\\c:1"',
    );
  });
});

describe("serializeRelayedStatus", () => {
  it("diz que o status veio do backend, e de qual", () => {
    expect(serializeRelayedStatus({ receivedStatus: 502, nextHop: BACKEND })).toBe('frevo; received-status=502; next-hop="localhost:3000"');
  });
});

describe("appendProxyStatus", () => {
  it("sem um Proxy-Status recebido, o do frevo é o único", () => {
    expect(appendProxyStatus(new Map(), MEMBER).get("proxy-status")).toBe(MEMBER);
  });

  it("acrescenta o do frevo depois do que veio do backend", () => {
    const received = new Map([["proxy-status", ["cdn; error=dns_timeout"]]]);

    expect(appendProxyStatus(received, MEMBER).get("proxy-status")).toEqual(["cdn; error=dns_timeout", MEMBER]);
  });

  it("mantém os outros campos", () => {
    expect(appendProxyStatus(new Map([["content-type", "text/html"]]), MEMBER).get("content-type")).toBe("text/html");
  });
});
