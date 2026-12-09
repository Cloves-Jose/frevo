import { BACKEND_STATE, type BackendState, type BackendStatus } from "@frevo/events";
import { optionalField } from "../shared/optional-field.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";
import type { BackendCondition, BackendHealth } from "./backend-health.js";
import type { LoadBalancer } from "./load-balancer.js";

export type BackendStatusListener = (status: BackendStatus) => void;

// Os backends como o painel os mostra: o estado, que vem da saúde, e as requisições em andamento, do balanceador.
export class BackendBoard {
    constructor(
        private readonly health: BackendHealth,
        private readonly balancer: LoadBalancer,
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
            inFlight: this.balancer.countInFlight(backend),
        };
    }
}

function stateOf(condition: BackendCondition): BackendState {
    return condition.outage === undefined ? BACKEND_STATE.UP : BACKEND_STATE.DOWN;
}
