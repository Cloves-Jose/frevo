import { PROXY_ERROR } from "@frevo/events";
import type { BackendOutage } from "../../src/proxy/backend-health.js";
import { untranslated } from "./language.js";

// O motivo mais comum em desenvolvimento: nada ouvindo na porta do backend.
export function refusedBecause(message: string): BackendOutage {
  return { message: untranslated(message), error: PROXY_ERROR.CONNECTION_REFUSED };
}
