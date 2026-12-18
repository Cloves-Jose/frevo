import { pluralize } from "../../../shared/lib";
import type { TrafficPageMessages } from "./traffic-page-messages";

const EXCHANGE_FORMS = { one: "exchange", other: "exchanges" };
const NEW_EXCHANGE_FORMS = { one: "new exchange has", other: "new exchanges have" };

export const EN: TrafficPageMessages = {
    title: "Live traffic",
    subtitle: "Every request that goes through frevo, in order of arrival, with the newest at the bottom.",
    actions: { export: "Export", clear: "Clear", pause: "Pause stream", resume: "Resume stream" },
    notices: {
        reconnecting: "Reconnecting to frevo. The list stays still until the connection is back.",
        paused: (arrived) => `List paused: ${arrived} ${pluralize(arrived, NEW_EXCHANGE_FORMS)} arrived since then.`,
    },
    filters: {
        barLabel: "Traffic filters",
        searchLabel: "Search the path",
        searchPlaceholder: "Search the path...",
        choices: {
            status: { label: "Status", all: "All statuses" },
            origin: { label: "Source", all: "All sources" },
            method: { label: "Method", all: "All methods" },
            backend: { label: "Backend", all: "All backends" },
        },
        failed: "Failed",
        yourCode: "Your code",
        proxy: "Proxy",
        connection: "Connection",
        clear: "Clear filters",
        count: (shown, total) => `${shown} of ${total} ${pluralize(total, EXCHANGE_FORMS)}`,
    },
    list: {
        label: "List of exchanges",
        caption: "Live exchanges, oldest first",
        columns: {
            time: "Time",
            method: "Method",
            target: "Path",
            status: "Status",
            backend: "Backend",
            duration: "Duration",
            size: "Size",
            kind: "Type",
        },
        goToEnd: "Go to the end",
    },
    tags: { proxy: "proxy", connection: "connection", interrupted: "interrupted", abandoned: "abandoned by the client" },
    noTraffic: "No exchanges yet. Send frevo a request to see it here:",
    cleared: "List cleared. New exchanges show up here.",
    noMatch: "No exchanges match these filters.",
};
