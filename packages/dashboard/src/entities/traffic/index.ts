export { applyStreamMessage, comesFromRestartedServer } from "./model/stream-messages";
export { RESYNC_DELAY_MS, TrafficConnection } from "./model/traffic-connection";
export { TrafficConnectionContext, useTrafficState } from "./model/traffic-context";
export {
    CONNECTION_STATUS,
    INITIAL_TRAFFIC_STATE,
    trafficFromSnapshot,
    type ConnectionStatus,
    type TrafficData,
    type TrafficState,
} from "./model/traffic-state";
