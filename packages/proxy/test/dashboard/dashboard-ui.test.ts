import { DASHBOARD_PATH } from "@frevo/events";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_DASHBOARD_ROUTES_OPTIONS } from "../../src/dashboard/dashboard-routes.js";
import { createDashboardHandler } from "../../src/dashboard/dashboard-server.js";
import { isDashboardUiBuilt } from "../../src/dashboard/dashboard-ui.js";
import { TrafficHub } from "../../src/dashboard/traffic-hub.js";
import { HEADER } from "../../src/http/constants.js";
import type { HttpResponse } from "../../src/http/response.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { sourcesFor } from "../support/dashboard-sources.js";
import { BUILT_PAGE, BUILT_SCRIPT, DashboardUiFixture } from "../support/dashboard-ui.js";
import { expectHttpResponse } from "../support/handler-response.js";
import { buildRequest } from "../support/http-request.js";
import { TEST_LOCALE } from "../support/language.js";
import { readStreamedBody } from "../support/response-body.js";

const CONNECTION = { remoteAddress: "127.0.0.1" };
const LOCAL_HOST = { host: "localhost:8081" };

let ui: DashboardUiFixture;

beforeAll(async () => {
  ui = await DashboardUiFixture.create();
});

afterAll(async () => {
  await ui.remove();
});

async function requestPanel(target: string, { uiDirectory = ui.builtDirectory, headers = LOCAL_HOST } = {}): Promise<HttpResponse> {
  const handle = createDashboardHandler(sourcesFor(new TrafficHub()), { ...DEFAULT_DASHBOARD_ROUTES_OPTIONS, uiDirectory, locale: TEST_LOCALE });
  return expectHttpResponse(await handle(buildRequest({ target, headers }), CONNECTION));
}

async function readText(response: HttpResponse): Promise<string> {
  return (await readStreamedBody(response.body)).toString();
}

describe("painel servido pelo servidor do dashboard", () => {
  describe("com o painel compilado", () => {
    it("entrega a página na raiz", async () => {
      const response = await requestPanel("/");

      expect([response.status, await readText(response)]).toEqual([STATUS_CODE.OK, BUILT_PAGE]);
    });

    it("entrega os assets com o tipo pela extensão", async () => {
      const response = await requestPanel("/assets/app.js");

      expect(response.headers?.get(HEADER.CONTENT_TYPE)).toContain("text/javascript");
      expect(await readText(response)).toBe(BUILT_SCRIPT);
    });

    it("só deixa a página carregar o que vem da própria origem, e nenhum site a embutir", async () => {
      const response = await requestPanel("/");

      expect(response.headers?.get(HEADER.CONTENT_SECURITY_POLICY)).toBe("default-src 'self'; frame-ancestors 'none'");
    });

    it("pede ao navegador que revalide os arquivos, para um build novo não aparecer velho", async () => {
      const response = await requestPanel("/assets/app.js");

      expect(response.headers?.get(HEADER.CACHE_CONTROL)).toBe("no-cache");
    });

    it("responde 404 para um asset que não existe", async () => {
      expect((await requestPanel("/assets/nada.js")).status).toBe(STATUS_CODE.NOT_FOUND);
    });

    it("devolve a página para o endereço de uma tela, que o roteador decide no navegador", async () => {
      const response = await requestPanel("/trafego/42");

      expect([response.status, await readText(response)]).toEqual([STATUS_CODE.OK, BUILT_PAGE]);
    });

    it("não devolve a página para um caminho desconhecido da API", async () => {
      expect((await requestPanel("/api/nada")).status).toBe(STATUS_CODE.NOT_FOUND);
    });

    it("continua atendendo a API antes dos arquivos", async () => {
      const response = await requestPanel(DASHBOARD_PATH.SNAPSHOT);

      expect(response.headers?.get(HEADER.CONTENT_TYPE)).toContain("application/json");
    });

    it("recusa a página para um Host de fora, como a API", async () => {
      const response = await requestPanel("/", { headers: { host: "evil.example" } });

      expect(response.status).toBe(STATUS_CODE.FORBIDDEN);
    });
  });

  describe("sem o painel compilado", () => {
    it("explica na raiz como compilar o painel", async () => {
      const response = await requestPanel("/", { uiDirectory: ui.unbuiltDirectory });

      expect(response.status).toBe(STATUS_CODE.SERVICE_UNAVAILABLE);
      expect(response.body).toContain("o painel não foi compilado");
    });

    it("responde 404 para um asset", async () => {
      expect((await requestPanel("/assets/app.js", { uiDirectory: ui.unbuiltDirectory })).status).toBe(STATUS_CODE.NOT_FOUND);
    });

    it("explica no endereço de uma tela como compilar o painel", async () => {
      const response = await requestPanel("/trafego", { uiDirectory: ui.unbuiltDirectory });

      expect(response.status).toBe(STATUS_CODE.SERVICE_UNAVAILABLE);
    });

    it("continua atendendo a API", async () => {
      const response = await requestPanel(DASHBOARD_PATH.SNAPSHOT, { uiDirectory: ui.unbuiltDirectory });

      expect(response.status).toBe(STATUS_CODE.OK);
    });
  });
});

describe("isDashboardUiBuilt", () => {
  it("reconhece a pasta com a página do painel", () => {
    expect(isDashboardUiBuilt(ui.builtDirectory)).toBe(true);
  });

  it("não reconhece a pasta que não existe", () => {
    expect(isDashboardUiBuilt(ui.unbuiltDirectory)).toBe(false);
  });
});
