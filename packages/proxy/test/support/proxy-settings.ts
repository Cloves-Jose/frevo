import type { BackendAddress, BackendList } from "../../src/proxy/backend-address.js";
import type { BackendTimeouts } from "../../src/proxy/backend-exchange.js";
import { BackendHealth } from "../../src/proxy/backend-health.js";
import { createConnectionPool } from "../../src/proxy/connection-pool.js";
import { InFlightRequests } from "../../src/proxy/in-flight-requests.js";
import { createLoadBalancer, type BalancingStrategy, type LoadBalancer } from "../../src/proxy/load-balancer.js";
import { KEEP_PATH, type PathRewrite } from "../../src/proxy/path-rewrite.js";
import type { ProxySettings } from "../../src/proxy/proxy-handler.js";
import type { NonEmptyArray } from "../../src/shared/non-empty-array.js";
import { succeed } from "../../src/shared/result.js";
import { wholePoolOf } from "./backend-pool.js";
import { TEST_LOCALE } from "./language.js";
import { LogBook } from "./log-book.js";
import { LOCALHOST } from "./tcp-server.js";

// Curtos para que os testes de timeout não esperem os 5 s e os 30 s de produção.
export const SHORT_TIMEOUTS: BackendTimeouts = { connectMs: 100, responseMs: 100 };
// Só para preencher a saúde nos testes com um balanceador próprio: nenhuma conexão é aberta com ele.
const UNUSED_BACKEND: BackendAddress = { host: LOCALHOST, port: 1 };

export function settingsFor(port: number, rewritePath: PathRewrite = KEEP_PATH): ProxySettings {
  return settingsAcross("round-robin", [port], rewritePath);
}

export function settingsAcross(strategy: BalancingStrategy, ports: NonEmptyArray<number>, rewritePath: PathRewrite = KEEP_PATH): ProxySettings {
  const health = new BackendHealth(localBackendsAt(ports));
  return { balancer: createLoadBalancer(strategy, wholePoolOf(health), new InFlightRequests()), health, connections: createConnectionPool(health), timeouts: SHORT_TIMEOUTS, rewritePath, logger: new LogBook(), locale: TEST_LOCALE };
}

// Com um balanceador de teste, a saúde só existe porque o handler a exige: nenhum backend dela é emprestado.
export function settingsWith(balancer: LoadBalancer): ProxySettings {
  const health = new BackendHealth([UNUSED_BACKEND]);
  return { balancer, health, connections: createConnectionPool(health), timeouts: SHORT_TIMEOUTS, rewritePath: KEEP_PATH, logger: new LogBook(), locale: TEST_LOCALE };
}

// Um balanceador que empresta sempre o mesmo backend e avisa o teste quando ele é devolvido.
export function lendingOnce(port: number, release: () => void): LoadBalancer {
  return { acquire: () => succeed({ backend: { host: LOCALHOST, port }, release }) };
}

function localBackendsAt([first, ...rest]: NonEmptyArray<number>): BackendList {
  const localBackendAt = (port: number): BackendAddress => ({ host: LOCALHOST, port });
  return [localBackendAt(first), ...rest.map(localBackendAt)];
}
