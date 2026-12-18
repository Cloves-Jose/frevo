import { pluralize } from "../../../shared/lib";
import type { TrafficPageMessages } from "./traffic-page-messages";

const EXCHANGE_FORMS = { one: "intercambio", other: "intercambios" };
const NEW_EXCHANGE_FORMS = { one: "intercambio nuevo llegó", other: "intercambios nuevos llegaron" };

export const ES: TrafficPageMessages = {
    title: "Tráfico en vivo",
    subtitle: "Cada petición que pasa por frevo, en el orden en que llegó, con las nuevas abajo.",
    actions: { export: "Exportar", clear: "Limpiar", pause: "Pausar stream", resume: "Reanudar stream" },
    notices: {
        reconnecting: "Reconectando con frevo. La lista queda detenida hasta que vuelva la conexión.",
        paused: (arrived) => `Lista en pausa: ${arrived} ${pluralize(arrived, NEW_EXCHANGE_FORMS)} desde entonces.`,
    },
    filters: {
        barLabel: "Filtros del tráfico",
        searchLabel: "Buscar en la ruta",
        searchPlaceholder: "Buscar en la ruta...",
        choices: {
            status: { label: "Estado", all: "Todos los estados" },
            origin: { label: "Origen", all: "Todos los orígenes" },
            method: { label: "Método", all: "Todos los métodos" },
            backend: { label: "Backend", all: "Todos los backends" },
        },
        failed: "Con fallo",
        yourCode: "Tu código",
        proxy: "Proxy",
        connection: "Conexión",
        clear: "Limpiar filtros",
        count: (shown, total) => `${shown} de ${total} ${pluralize(total, EXCHANGE_FORMS)}`,
    },
    list: {
        label: "Lista de intercambios",
        caption: "Intercambios en vivo, del más antiguo al más nuevo",
        columns: {
            time: "Hora",
            method: "Método",
            target: "Ruta",
            status: "Estado",
            backend: "Backend",
            duration: "Duración",
            size: "Tamaño",
            kind: "Tipo",
        },
        goToEnd: "Ir al final",
    },
    tags: { proxy: "proxy", connection: "conexión", interrupted: "interrumpida", abandoned: "abandonada por el cliente" },
    noTraffic: "Todavía no hay intercambios. Envía una petición a frevo para verla aquí:",
    cleared: "Lista limpia. Los intercambios nuevos aparecen aquí.",
    noMatch: "Ningún intercambio con estos filtros.",
};
