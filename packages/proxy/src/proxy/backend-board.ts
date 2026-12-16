import { BACKEND_STATE, type BackendState, type BackendStatus } from "@frevo/events";
import { optionalField } from "../shared/optional-field.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";
import type { BackendCondition, BackendHealth } from "./backend-health.js";
import type { InFlightRequests } from "./in-flight-requests.js";
import { listPrefixesServedBy, type RouteList } from "./route.js";

export type BackendStatusListener = (status: BackendStatus) => void;

// Os backends como o painel os mostra: o estado, que vem da saúde, as requisições em andamento, somadas as de todas as
// rotas, e quais rotas cada um atende.
export class BackendBoard {
    constructor(
        private readonly health: BackendHealth,
        private readonly inFlight: InFlightRequests,
        private readonly routes: RouteList,
    ) {}

    listStatuses(): BackendStatus[] {
        return this.health.listAll().map((backend) => this.describe(backend));
    }

    // A cada vez que um backend cai ou volta.
    watch(listener: BackendStatusListener): void {
        this.health.watchTransitions((backend) => listener(this.describe(backend)));
    }

    private describe(backend: BackendAddress): BackendStatus {
        const condition = this.health.describe(backend);
        return {
            address: serializeAuthority(backend),
            state: stateOf(condition),
            since: condition.since.toISOString(),
            ...optionalField("reason", condition.outage?.error),
            inFlight: this.inFlight.countOf(backend),
            routes: listPrefixesServedBy(backend, this.routes),
        };
    }
}

function stateOf(condition: BackendCondition): BackendState {
    return condition.outage === undefined ? BACKEND_STATE.UP : BACKEND_STATE.DOWN;
}
