import { PROXY_ERROR } from "@frevo/events";
import { describe, expect, it } from "vitest";
import { respondToRefusalsIn } from "../../src/http/refusal.js";
import { STATUS_CODE } from "../../src/http/status.js";
import type { BackendAddress } from "../../src/proxy/backend-address.js";
import {
  appendProxyStatus,
  markRefusalsAsProxy,
  serializeGeneratedStatus,
  serializeRelayedStatus,
} from "../../src/proxy/proxy-status.js";
import { TEST_LOCALE } from "../support/language.js";
import { buildRefusal } from "../support/refusal.js";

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

describe("markRefusalsAsProxy", () => {
  it("diz que a recusa da conexão veio do frevo, por uma requisição inválida", () => {
    const response = markRefusalsAsProxy(respondToRefusalsIn(TEST_LOCALE))(buildRefusal());

    expect(response.headers?.get("proxy-status")).toBe("frevo; error=http_request_error");
  });

  it("mantém o status, o corpo e os campos da resposta que decorou", () => {
    const respond = () => ({ status: STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE, headers: new Map([["x-extra", "1"]]), body: "grande" });

    const response = markRefusalsAsProxy(respond)(buildRefusal());

    expect(response).toMatchObject({ status: STATUS_CODE.REQUEST_HEADER_FIELDS_TOO_LARGE, body: "grande", headers: new Map([["x-extra", "1"], ["proxy-status", "frevo; error=http_request_error"]]) });
  });
});
