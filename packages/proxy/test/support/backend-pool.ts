import type { BackendAddress } from "../../src/proxy/backend-address.js";
import type { BackendHealth, BackendPool } from "../../src/proxy/backend-health.js";

// Todos os backends da saúde num grupo só, como no --target, em que há uma rota.
export function wholePoolOf(health: BackendHealth): BackendPool {
  return health.poolOf(health.listAll());
}

export function availableIn(health: BackendHealth): BackendAddress[] {
  return wholePoolOf(health).listAvailable();
}
