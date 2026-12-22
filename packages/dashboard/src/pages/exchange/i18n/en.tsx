import { ATTEMPT_RESPONDED, COMPLETION, PROXY_ERROR, SIMULATED_FAULT, TUNNEL_CLOSER } from "@frevo/events";

import { CORS_PROBLEM } from "../../../entities/traffic";
import { REPLAY_STATE } from "../model/replay-state";
import type { ExchangeMessages } from "./exchange-messages";

export const EN: ExchangeMessages = {
    page: {
        breadcrumb: "Path to this screen",
        liveTraffic: "Live traffic",
        exchange: (id) => `Exchange ${id}`,
        subtitle: "The details of a request that went through frevo.",
        notRetained: (retained) =>
            `This exchange is no longer stored: frevo keeps the last ${retained} and starts from scratch when it restarts.`,
        seeLiveTraffic: "See the live traffic",
        lasted: (duration) => `took ${duration}`,
        backend: "backend",
        replayOf: (id) => `Replay of exchange ${id}`,
    },
    replay: {
        button: "Replay request",
        notes: {
            [REPLAY_STATE.IDLE]: "Sends it to the backend again, with the same body and headers.",
            [REPLAY_STATE.REQUESTING]: "Replaying…",
            [REPLAY_STATE.WAITING]: "Replaying…",
            [REPLAY_STATE.MISSING]: "frevo no longer keeps this exchange: it keeps the last 500.",
            [REPLAY_STATE.FAILED]: "frevo did not answer the request.",
        },
        notKept: "frevo does not keep a WebSocket or a body over 64 KiB for replay.",
    },
    curl: {
        button: "Copy as curl",
        copied: "Copied.",
        failed: "The browser did not allow copying.",
        bodyOmitted: (size) => `The body (${size}) is not recorded and was left out.`,
        valuesMasked: "Masked values were copied as <hidden>.",
        placeholder: "<hidden>",
    },
    whatHappened: {
        title: "What happened",
        whatToDo: "What to do:",
        learnMore: "Learn about this error",
        learnStatus: (status) => `Learn about ${status}`,
        searchLog: ({ time, requestId, route }) => (
            <>
                In the log, look around {time}, for the X-Request-Id {requestId} or for {route}.
            </>
        ),
    },
    cors: {
        title: "Blocked by the browser (CORS)",
        blocked: (origin) => <>The page at {origin} cannot read this response</>,
        note: "frevo infers the block from the headers. The rule only applies to browsers: the same call works in curl.",
        learnMore: "Learn about CORS",
        problems: {
            [CORS_PROBLEM.HIDDEN_PROXY_ERROR]: () => ({
                whatHappened:
                    "frevo generated this response, without the CORS headers. The browser shows a CORS error, but the problem is another one.",
                whatToDo: "Fix the error frevo responded with, not the CORS configuration.",
            }),
            [CORS_PROBLEM.PREFLIGHT_REFUSED]: ({ detail }) => ({
                whatHappened: `Before the request, the browser asks with an OPTIONS (the preflight) whether it may send it. The answer was ${detail}, and the request is never sent.`,
                whatToDo: "Make the backend answer the OPTIONS on this route with a 204 and the CORS headers, before authentication.",
            }),
            [CORS_PROBLEM.MISSING_ALLOW_ORIGIN]: ({ origin }) => ({
                whatHappened: "The response does not say that other origins may read it: Access-Control-Allow-Origin is missing.",
                whatToDo: `In the backend, respond with Access-Control-Allow-Origin: ${origin}.`,
            }),
            [CORS_PROBLEM.OTHER_ORIGIN_ALLOWED]: ({ origin, detail }) => ({
                whatHappened: `The response allows ${detail}, and the page is at ${origin}. The two must be identical, including the protocol and the port, and only one value is accepted.`,
                whatToDo: `In the backend, add ${origin} to the allowed origins and return only the one that made the call.`,
            }),
            [CORS_PROBLEM.WILDCARD_WITH_CREDENTIALS]: ({ origin }) => ({
                whatHappened: "The request carried cookies, and in that case the browser does not accept Access-Control-Allow-Origin: *.",
                whatToDo: `In the backend, replace the * with ${origin} and add Access-Control-Allow-Credentials: true.`,
            }),
            [CORS_PROBLEM.MISSING_ALLOW_CREDENTIALS]: () => ({
                whatHappened: "The request carried cookies, and the response does not say that it accepts credentials.",
                whatToDo: "In the backend, add Access-Control-Allow-Credentials: true.",
            }),
            [CORS_PROBLEM.METHOD_NOT_ALLOWED]: ({ detail }) => ({
                whatHappened: `The preflight asked for the ${detail} method, and the response does not allow it.`,
                whatToDo: `In the backend, include ${detail} in Access-Control-Allow-Methods.`,
            }),
            [CORS_PROBLEM.HEADER_NOT_ALLOWED]: ({ detail }) => ({
                whatHappened: `The preflight asked for headers the response does not allow: ${detail}.`,
                whatToDo: `In the backend, include ${detail} in Access-Control-Allow-Headers.`,
            }),
        },
    },
    attempts: {
        title: "Attempts",
        connectedIn: (duration) => `connected in ${duration}`,
        reusedConnection: "reused connection",
        note: "When the connection does not even open, frevo takes the backend out of rotation and tries the next one.",
        outcomes: {
            [ATTEMPT_RESPONDED]: "responded",
            [PROXY_ERROR.CONNECTION_REFUSED]: "refused the connection",
            [PROXY_ERROR.CONNECTION_TERMINATED]: "closed the connection without responding",
            [PROXY_ERROR.CONNECTION_TIMEOUT]: "did not accept the connection in time",
            [PROXY_ERROR.DNS_ERROR]: "was not found in the DNS",
            [PROXY_ERROR.HTTP_PROTOCOL_ERROR]: "answered something that is not valid HTTP",
            [PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE]: "responded with oversized headers",
            [PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE]: "closed the connection halfway through the response",
            [PROXY_ERROR.HTTP_RESPONSE_TIMEOUT]: "did not respond in time",
            [PROXY_ERROR.PROXY_INTERNAL_ERROR]: "was not reached: frevo ran out of system ports or files",
        },
    },
    timeline: {
        title: "Timeline",
        total: (duration) => `${duration} in total`,
        failedHere: "(it failed here)",
        replacedConnection:
            "The backend closed a reused connection before responding, and frevo sent the request again over a new one. It may appear twice in the backend's log.",
        steps: {
            arrival: "Request read from client",
            simulatedLatency: "Simulated latency (chaos)",
            requestWait: "Waiting for the request",
            attempts: (count) => `${count} attempts on backends`,
            frevoDecision: "frevo's decision",
            frevoAnswer: "Response prepared by frevo",
            connection: "Connecting to the backend",
            reusedConnection: "Reused connection",
            sending: "Sending to the backend",
            responseWait: "Waiting for the response",
            tunnel: "Tunnel open",
            delivery: (status) => `${status} sent to the client`,
        },
        notes: {
            closedByBackend: (timeout) =>
                `The wait ended because the backend closed the connection, not because of a timeout: the response timeout is ${timeout}.`,
            refused: "The backend refused the connection: it was not a timeout.",
            connectTimeout: (timeout) => `frevo gave up at the connection timeout of ${timeout}.`,
            responseTimeout: (timeout) => `frevo gave up at the response timeout of ${timeout}. --timeout changes it.`,
            bodyCut: "The backend closed the connection halfway through the body: it was not a timeout.",
            simulated: "The failure was simulated after the backend responded: its times are the real ones.",
        },
    },
    statusNotes: { proxy: "generated by the proxy", connection: "refused by frevo" },
    completions: {
        [COMPLETION.COMPLETE]: "complete",
        [COMPLETION.INTERRUPTED]: "interrupted",
        [COMPLETION.ABANDONED]: "abandoned by the client",
    },
    summary: {
        title: "Summary",
        time: "Time",
        duration: "Duration",
        kind: "Type",
        backend: "Backend",
        client: "Client",
        simulatedLatency: "Simulated latency",
        simulatedFault: "Simulated failure",
        sentBody: "Request body",
        receivedBytes: "Bytes received",
        fromBackend: "From the backend",
        toClient: "To the client",
        clientToBackend: "Client → backend",
        backendToClient: "Backend → client",
        closedBy: "Closed by",
        response: "Response",
        closers: { [TUNNEL_CLOSER.CLIENT]: "client", [TUNNEL_CLOSER.BACKEND]: "backend" },
        faults: {
            [SIMULATED_FAULT.ERROR]: "500 instead of the response",
            [SIMULATED_FAULT.DROP]: "connection dropped",
            [SIMULATED_FAULT.CUT]: "body cut halfway",
        },
    },
    headers: {
        title: "Request headers",
        comparedTitle: "Request headers: what changed along the way",
        caption: "The headers the client sent",
        comparedCaption: "Each header on both hops",
        maskedNote: "Sensitive headers are masked",
        rewritten: "The backend received the rewritten path:",
        columns: {
            header: "Header",
            toFrevo: "From the client to frevo",
            toBackend: "From frevo to the backend",
            why: "Why",
        },
        changes: { same: "Same", changed: "Changed", added: "Added", removed: "Removed" },
        removed: "removed",
        reasons: {
            "own-connection": "each hop has its own connection",
            calculated: "calculated by frevo",
            "body-already-read": "frevo has already read the whole body",
            "client-value-discarded": "the client's value is discarded",
            required: "required in HTTP/1.1",
            "client-address": "the client's address",
            "client-address-appended": "the client's address at the end of the list",
            "requested-host": "the requested host",
            "stripped-prefix": "prefix removed from the path",
            "original-protocol": "the original protocol",
            "log-correlation": "log correlation",
            "unacceptable-id": "the client's was not an acceptable id",
            "hop-by-hop": "hop-by-hop field",
        },
        readTheRule: "why",
        reveal: "Reveal",
        hide: "Hide",
    },
    received: {
        title: "What arrived from the client",
        total: (size) => `${size} in total`,
        noLine: "(no line)",
        note: "For a refused request, frevo keeps only the first line, not the headers.",
    },
    responses: {
        backendTitle: "Backend response",
        noneTitle: "No valid response received",
        noneNote: "Had the backend responded, its status line and headers would show up here.",
        clientTitle: "Response sent to the client",
        tunnelBody: "After the 101, the connection became a tunnel: the messages are not shown.",
        noBody: "This response has no body.",
        sendingBody: "The body is still being sent.",
        body: (size) => `${size} body.`,
        bodiesNotShown: "Bodies are not shown in this version of the dashboard.",
    },
};
