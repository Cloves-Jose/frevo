import { pluralize } from "../../../shared/lib";
import type { HomeMessages } from "./home-messages";

const CONNECTION_FORMS = { one: "conexión", other: "conexiones" };

export const ES: HomeMessages = {
    title: "Vista general",
    subtitle: "El último minuto del tráfico que pasó por frevo, actualizado cada segundo.",
    metrics: {
        "request-rate": {
            label: "Peticiones por segundo",
            explanation: "El promedio de peticiones que terminaron cada segundo en el último minuto.",
        },
        "first-byte-latency": {
            label: "Tiempo hasta el primer byte",
            explanation:
                "Desde el final de la lectura de la petición hasta el primer byte de la respuesta, en el último minuto. La mitad de los intercambios fue más rápida que el p50, y solo el 5% fue más lento que el p95.",
        },
        errors: {
            label: "Errores 4xx y 5xx, por origen",
            explanation:
                "Respuestas 4xx y 5xx del último minuto, separadas según quién las generó: el backend, las rutas de la aplicación, el proxy o la conexión.",
        },
        "open-now": {
            label: "Abiertos ahora",
            explanation:
                "Conexiones de clientes con frevo en este momento, sin contar las del panel, y cuántas respuestas en stream y túneles de WebSocket están en curso.",
        },
    },
    whatIs: (metric) => `Qué es ${metric}`,
    errorOrigins: { backend: "Backend", proxy: "Proxy", application: "Aplicación", connection: "Conexión" },
    connections: (count) => pluralize(count, CONNECTION_FORMS),
    streams: "Streams",
    tunnels: "Túneles",
    backends: {
        title: "Backends",
        states: { up: "Activo", down: "Inactivo" },
        since: (time) => `Desde las ${time}`,
        routes: (prefixes) => `Rutas: ${prefixes}`,
        noBackends: (targetOption) => (
            <>
                Sin backends: frevo está atendiendo con las rutas de la aplicación. Para usarlo como proxy, ejecútalo con {targetOption}.
            </>
        ),
    },
    lastError: {
        title: "Último error",
        noFailure: "Ningún fallo desde que frevo se inició.",
        learnMore: "Entender este error",
    },
    recent: {
        title: "Últimos intercambios",
        caption: "Últimos intercambios, del más reciente al más antiguo",
        noExchanges: "Todavía no hay intercambios: las peticiones aparecen aquí en cuanto pasan por frevo.",
        time: "Hora",
        request: "Petición",
        status: "Estado",
        kind: "Tipo",
        backend: "Backend",
        duration: "Duración",
        bytes: "Bytes",
    },
};
