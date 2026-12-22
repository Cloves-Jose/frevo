import { ATTEMPT_RESPONDED, COMPLETION, PROXY_ERROR, SIMULATED_FAULT, TUNNEL_CLOSER } from "@frevo/events";

import { CORS_PROBLEM } from "../../../entities/traffic";
import { REPLAY_STATE } from "../model/replay-state";
import type { ExchangeMessages } from "./exchange-messages";

export const ES: ExchangeMessages = {
    page: {
        breadcrumb: "Camino hasta esta pantalla",
        liveTraffic: "Tráfico en vivo",
        exchange: (id) => `Intercambio ${id}`,
        subtitle: "El detalle de una petición que pasó por frevo.",
        notRetained: (retained) =>
            `Este intercambio ya no está guardado: frevo conserva los últimos ${retained} y empieza de cero cuando se reinicia.`,
        seeLiveTraffic: "Ver el tráfico en vivo",
        lasted: (duration) => `duró ${duration}`,
        backend: "backend",
        replayOf: (id) => `Repetición del intercambio ${id}`,
    },
    replay: {
        button: "Repetir petición",
        notes: {
            [REPLAY_STATE.IDLE]: "La envía de nuevo al backend, con el mismo cuerpo y las mismas cabeceras.",
            [REPLAY_STATE.REQUESTING]: "Repitiendo…",
            [REPLAY_STATE.WAITING]: "Repitiendo…",
            [REPLAY_STATE.MISSING]: "frevo ya no guarda este intercambio: mantiene los últimos 500.",
            [REPLAY_STATE.FAILED]: "frevo no respondió a la petición.",
        },
        notKept: "frevo no guarda un WebSocket ni un cuerpo de más de 64 KiB para repetirlo.",
    },
    curl: {
        button: "Copiar como curl",
        copied: "Copiado.",
        failed: "El navegador no permitió copiar.",
        bodyOmitted: (size) => `El cuerpo (${size}) no se graba y quedó fuera.`,
        valuesMasked: "Los valores enmascarados se copiaron como <oculto>.",
        placeholder: "<oculto>",
    },
    whatHappened: {
        title: "Qué pasó",
        whatToDo: "Qué hacer:",
        learnMore: "Entender este error",
        learnStatus: (status) => `Entender el ${status}`,
        searchLog: ({ time, requestId, route }) => (
            <>
                En el log, busca cerca de las {time}, por el X-Request-Id {requestId} o por {route}.
            </>
        ),
    },
    cors: {
        title: "Bloqueada por el navegador (CORS)",
        blocked: (origin) => <>La página de {origin} no puede leer esta respuesta</>,
        note: "frevo deduce el bloqueo a partir de las cabeceras. La regla solo vale para navegadores: con curl, la misma llamada funciona.",
        learnMore: "Entender el CORS",
        problems: {
            [CORS_PROBLEM.HIDDEN_PROXY_ERROR]: () => ({
                whatHappened:
                    "frevo generó esta respuesta, sin las cabeceras de CORS. El navegador muestra un error de CORS, pero el problema es otro.",
                whatToDo: "Resuelve el error que respondió frevo, y no la configuración de CORS.",
            }),
            [CORS_PROBLEM.PREFLIGHT_REFUSED]: ({ detail }) => ({
                whatHappened: `Antes de la petición, el navegador pregunta con un OPTIONS (el preflight) si puede hacerla. La respuesta fue ${detail}, y la petición ni siquiera sale.`,
                whatToDo: "Haz que el backend responda al OPTIONS de esta ruta con un 204 y las cabeceras de CORS, antes de la autenticación.",
            }),
            [CORS_PROBLEM.MISSING_ALLOW_ORIGIN]: ({ origin }) => ({
                whatHappened: "La respuesta no dice que otros orígenes puedan leerla: falta Access-Control-Allow-Origin.",
                whatToDo: `En el backend, responde con Access-Control-Allow-Origin: ${origin}.`,
            }),
            [CORS_PROBLEM.OTHER_ORIGIN_ALLOWED]: ({ origin, detail }) => ({
                whatHappened: `La respuesta permite ${detail}, y la página es de ${origin}. Los dos deben ser idénticos, con el protocolo y el puerto, y solo se acepta un valor.`,
                whatToDo: `En el backend, añade ${origin} a los orígenes permitidos y devuelve solo el que hizo la llamada.`,
            }),
            [CORS_PROBLEM.WILDCARD_WITH_CREDENTIALS]: ({ origin }) => ({
                whatHappened: "La petición llevó cookies, y en ese caso el navegador no acepta Access-Control-Allow-Origin: *.",
                whatToDo: `En el backend, cambia el * por ${origin} y añade Access-Control-Allow-Credentials: true.`,
            }),
            [CORS_PROBLEM.MISSING_ALLOW_CREDENTIALS]: () => ({
                whatHappened: "La petición llevó cookies, y la respuesta no dice que acepte credenciales.",
                whatToDo: "En el backend, añade Access-Control-Allow-Credentials: true.",
            }),
            [CORS_PROBLEM.METHOD_NOT_ALLOWED]: ({ detail }) => ({
                whatHappened: `El preflight preguntó por el método ${detail}, y la respuesta no lo permite.`,
                whatToDo: `En el backend, incluye ${detail} en Access-Control-Allow-Methods.`,
            }),
            [CORS_PROBLEM.HEADER_NOT_ALLOWED]: ({ detail }) => ({
                whatHappened: `El preflight preguntó por cabeceras que la respuesta no permite: ${detail}.`,
                whatToDo: `En el backend, incluye ${detail} en Access-Control-Allow-Headers.`,
            }),
        },
    },
    attempts: {
        title: "Intentos",
        connectedIn: (duration) => `conexión abierta en ${duration}`,
        reusedConnection: "conexión reutilizada",
        note: "Cuando la conexión ni siquiera se abre, frevo saca el backend de la rotación y prueba con el siguiente.",
        outcomes: {
            [ATTEMPT_RESPONDED]: "respondió",
            [PROXY_ERROR.CONNECTION_REFUSED]: "rechazó la conexión",
            [PROXY_ERROR.CONNECTION_TERMINATED]: "cerró la conexión sin responder",
            [PROXY_ERROR.CONNECTION_TIMEOUT]: "no aceptó la conexión a tiempo",
            [PROXY_ERROR.DNS_ERROR]: "no se encontró en el DNS",
            [PROXY_ERROR.HTTP_PROTOCOL_ERROR]: "respondió algo que no es HTTP válido",
            [PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE]: "respondió con cabeceras demasiado grandes",
            [PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE]: "cerró la conexión a mitad de la respuesta",
            [PROXY_ERROR.HTTP_RESPONSE_TIMEOUT]: "no respondió a tiempo",
            [PROXY_ERROR.PROXY_INTERNAL_ERROR]: "no se contactó: a frevo le faltó un puerto o un archivo del sistema",
        },
    },
    timeline: {
        title: "Línea de tiempo",
        total: (duration) => `${duration} en total`,
        failedHere: "(el fallo fue aquí)",
        replacedConnection:
            "El backend cerró una conexión reutilizada antes de responder, y frevo repitió la petición por una nueva. En el log del backend puede aparecer dos veces.",
        steps: {
            arrival: "Petición leída del cliente",
            simulatedLatency: "Latencia simulada (chaos)",
            requestWait: "Espera de la petición",
            attempts: (count) => `${count} intentos en los backends`,
            frevoDecision: "Decisión de frevo",
            frevoAnswer: "Respuesta preparada por frevo",
            connection: "Conexión con el backend",
            reusedConnection: "Conexión reutilizada",
            sending: "Envío al backend",
            responseWait: "Espera de la respuesta",
            tunnel: "Túnel abierto",
            delivery: (status) => `${status} enviado al cliente`,
        },
        notes: {
            closedByBackend: (timeout) =>
                `La espera terminó porque el backend cerró la conexión, y no por timeout: el plazo de respuesta es de ${timeout}.`,
            refused: "El backend rechazó la conexión: no fue un timeout.",
            connectTimeout: (timeout) => `frevo desistió al cumplirse el plazo de conexión, de ${timeout}.`,
            responseTimeout: (timeout) =>
                `frevo desistió al cumplirse el plazo de respuesta, de ${timeout}. La opción --timeout cambia ese plazo.`,
            bodyCut: "El backend cerró la conexión a mitad del cuerpo: no fue un timeout.",
            simulated: "El fallo se simuló después de que el backend respondiera: sus tiempos son los verdaderos.",
        },
    },
    statusNotes: { proxy: "generado por el proxy", connection: "rechazado por frevo" },
    completions: {
        [COMPLETION.COMPLETE]: "completa",
        [COMPLETION.INTERRUPTED]: "interrumpida",
        [COMPLETION.ABANDONED]: "abandonada por el cliente",
    },
    summary: {
        title: "Resumen",
        time: "Hora",
        duration: "Duración",
        kind: "Tipo",
        backend: "Backend",
        client: "Cliente",
        simulatedLatency: "Latencia simulada",
        simulatedFault: "Fallo simulado",
        sentBody: "Cuerpo enviado",
        receivedBytes: "Bytes recibidos",
        fromBackend: "Del backend",
        toClient: "Al cliente",
        clientToBackend: "Cliente → backend",
        backendToClient: "Backend → cliente",
        closedBy: "Cerrado por",
        response: "Respuesta",
        closers: { [TUNNEL_CLOSER.CLIENT]: "cliente", [TUNNEL_CLOSER.BACKEND]: "backend" },
        faults: {
            [SIMULATED_FAULT.ERROR]: "500 en lugar de la respuesta",
            [SIMULATED_FAULT.DROP]: "conexión cortada",
            [SIMULATED_FAULT.CUT]: "cuerpo cortado a la mitad",
        },
    },
    headers: {
        title: "Cabeceras de la petición",
        comparedTitle: "Cabeceras de la petición: qué cambió en el camino",
        caption: "Las cabeceras que envió el cliente",
        comparedCaption: "Cada cabecera en los dos saltos",
        maskedNote: "Las cabeceras sensibles se muestran enmascaradas",
        rewritten: "El backend recibió la ruta reescrita:",
        columns: {
            header: "Cabecera",
            toFrevo: "Del cliente a frevo",
            toBackend: "De frevo al backend",
            why: "Por qué",
        },
        changes: { same: "Igual", changed: "Modificada", added: "Añadida", removed: "Eliminada" },
        removed: "eliminada",
        reasons: {
            "own-connection": "cada salto tiene su propia conexión",
            calculated: "calculado por frevo",
            "body-already-read": "frevo ya leyó el cuerpo entero",
            "client-value-discarded": "el valor del cliente se descarta",
            required: "obligatoria en HTTP/1.1",
            "client-address": "dirección del cliente",
            "client-address-appended": "dirección del cliente al final de la lista",
            "requested-host": "host pedido",
            "stripped-prefix": "prefijo quitado de la ruta",
            "original-protocol": "protocolo original",
            "log-correlation": "correlación en los logs",
            "unacceptable-id": "el del cliente no era un id aceptable",
            "hop-by-hop": "campo de salto",
        },
        readTheRule: "por qué",
        reveal: "Mostrar",
        hide: "Ocultar",
    },
    received: {
        title: "Lo que llegó del cliente",
        total: (size) => `${size} en total`,
        noLine: "(ninguna línea)",
        note: "En una petición rechazada, frevo guarda solo la primera línea, y no las cabeceras.",
    },
    responses: {
        backendTitle: "Respuesta del backend",
        noneTitle: "No se recibió ninguna respuesta válida",
        noneNote: "Si el backend hubiera respondido, su línea de estado y sus cabeceras aparecerían aquí.",
        clientTitle: "Respuesta enviada al cliente",
        tunnelBody: "Después del 101, la conexión se convirtió en un túnel: los mensajes no se muestran.",
        noBody: "Esta respuesta no tiene cuerpo.",
        sendingBody: "El cuerpo todavía se está enviando.",
        body: (size) => `Cuerpo de ${size}.`,
        bodiesNotShown: "Los cuerpos no se muestran en esta versión del panel.",
    },
};
