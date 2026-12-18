import { pluralize } from "../../../shared/lib";
import type { HomeMessages } from "./home-messages";

const CONNECTION_FORMS = { one: "connection", other: "connections" };

export const EN: HomeMessages = {
    title: "Overview",
    subtitle: "The last minute of traffic through frevo, updated every second.",
    metrics: {
        "request-rate": {
            label: "Requests per second",
            explanation: "The average number of requests finished per second over the last minute.",
        },
        "first-byte-latency": {
            label: "Time to first byte",
            explanation:
                "From the end of reading the request to the first byte of the response, over the last minute. Half of the exchanges were faster than the p50, and only 5% were slower than the p95.",
        },
        errors: {
            label: "4xx and 5xx errors, by source",
            explanation:
                "4xx and 5xx responses from the last minute, split by who generated them: the backend, the application routes, the proxy or the connection.",
        },
        "open-now": {
            label: "Open now",
            explanation:
                "Client connections to frevo right now, not counting the dashboard's own, and how many streaming responses and WebSocket tunnels are in progress.",
        },
    },
    whatIs: (metric) => `What is ${metric}`,
    errorOrigins: { backend: "Backend", proxy: "Proxy", application: "Application", connection: "Connection" },
    connections: (count) => pluralize(count, CONNECTION_FORMS),
    streams: "Streams",
    tunnels: "Tunnels",
    backends: {
        title: "Backends",
        states: { up: "Up", down: "Down" },
        since: (time) => `Since ${time}`,
        routes: (prefixes) => `Routes: ${prefixes}`,
        noBackends: (targetOption) => (
            <>No backends: frevo is serving its own application routes. To use it as a proxy, run it with {targetOption}.</>
        ),
    },
    lastError: {
        title: "Last error",
        noFailure: "No failures since frevo started.",
        learnMore: "Learn about this error",
    },
    recent: {
        title: "Recent exchanges",
        caption: "Recent exchanges, newest first",
        noExchanges: "No exchanges yet: requests show up here as soon as they go through frevo.",
        time: "Time",
        request: "Request",
        status: "Status",
        kind: "Type",
        backend: "Backend",
        duration: "Duration",
        bytes: "Bytes",
    },
};
