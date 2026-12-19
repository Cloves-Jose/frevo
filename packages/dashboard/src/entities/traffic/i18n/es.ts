import { FREVO_ERROR, PROXY_ERROR, RESPONSE_ORIGIN, SIMULATED_FAULT } from "@frevo/events";

import type { TrafficMessages } from "./traffic-messages";

export const ES: TrafficMessages = {
    waitingForFrevo: "Esperando a frevo.",
    inProgress: "en curso",
    emptyRequest: "(petición vacía)",
    client: "cliente",
    backend: "backend",
    failedPart: {
        "client-link": "El fallo fue entre el cliente y frevo.",
        frevo: "El fallo fue en el propio frevo.",
        "backend-link": "El fallo fue entre frevo y el backend.",
    },
    verdicts: {
        [RESPONSE_ORIGIN.PROXY]: "Generado por el proxy, no por tu código",
        [RESPONSE_ORIGIN.CONNECTION]: "Rechazado por frevo antes de llegar a tu código",
        [RESPONSE_ORIGIN.APPLICATION]: "Fallo en las rutas de la aplicación de frevo",
        [RESPONSE_ORIGIN.BACKEND]: "Fallo en la respuesta de tu backend",
    },
    simulatedVerdict: "Simulado por frevo (--chaos): el fallo no es de tu código",
    causesByStatus: {
        400: {
            whatHappened: "La petición llegó mal formada, y frevo no pudo entenderla.",
            whatToDo: "Revisa la primera línea y las cabeceras que envió el cliente.",
        },
        408: {
            whatHappened: "La petición no terminó de llegar a tiempo.",
            whatToDo: "Revisa si el cliente envía el cuerpo entero: se detuvo a la mitad, o la red está lenta.",
        },
        413: {
            whatHappened: "El cuerpo de la petición superó el límite de tamaño de frevo.",
            whatToDo: "Aumenta maxBody en frevo.config.ts, hasta 50mb, o envía un cuerpo más pequeño.",
        },
        431: {
            whatHappened: "Las cabeceras de la petición superaron el límite de tamaño de frevo.",
            whatToDo: "Busca una cookie demasiado grande, que es la causa más común.",
        },
        501: {
            whatHappened: "La petición usa un método o una codificación que frevo no admite.",
            whatToDo: "Revisa el método y el Transfer-Encoding que envió el cliente.",
        },
        503: {
            whatHappened: "Ningún backend estaba activo para recibir la petición: todos salieron de la rotación.",
            whatToDo: "Consulta su estado en la vista general.",
        },
        505: {
            whatHappened: "La petición usa una versión de HTTP que frevo no admite.",
            whatToDo: "Configura el cliente para usar HTTP/1.1.",
        },
    },
    causesByType: {
        [PROXY_ERROR.CONNECTION_REFUSED]: {
            whatHappened: "El backend rechazó la conexión: no había nada escuchando en su puerto.",
            whatToDo: "Revisa que esté en ejecución y que el puerto sea el de --target.",
        },
        [PROXY_ERROR.CONNECTION_TERMINATED]: {
            whatHappened: "El backend cortó la conexión antes de responder.",
            whatToDo: "Suele ser una caída del handler: mira el log del backend a esa hora.",
        },
        [PROXY_ERROR.CONNECTION_TIMEOUT]: {
            whatHappened: "El backend no aceptó la conexión a tiempo.",
            whatToDo: "Revisa si está bloqueado, sobrecargado o detrás de un firewall que descarta los paquetes.",
        },
        [PROXY_ERROR.DESTINATION_NOT_FOUND]: {
            whatHappened: "Ninguna ruta de frevo atiende esa dirección, y la petición no llegó a ningún backend.",
            whatToDo: 'Revisa la dirección y routes en frevo.config.ts. La ruta "/" recibe lo que las demás no atienden.',
        },
        [PROXY_ERROR.DESTINATION_UNAVAILABLE]: {
            whatHappened: "Ningún backend estaba activo para recibir la petición.",
            whatToDo: "Consulta su estado en la vista general.",
        },
        [PROXY_ERROR.DNS_ERROR]: {
            whatHappened: "El nombre del backend no se encontró en el DNS.",
            whatToDo: "Revisa el host en --target.",
        },
        [PROXY_ERROR.HTTP_PROTOCOL_ERROR]: {
            whatHappened: "El backend respondió algo que no es HTTP válido.",
            whatToDo: "Revisa que el puerto de --target sea el del servidor HTTP, y no el de otro servicio.",
        },
        [PROXY_ERROR.HTTP_REQUEST_DENIED]: {
            whatHappened: "El cliente superó el límite de --rate-limit.",
            whatToDo: "Puede intentarlo de nuevo después del tiempo indicado en Retry-After.",
        },
        [PROXY_ERROR.HTTP_REQUEST_ERROR]: {
            whatHappened: "frevo rechazó la petición antes de reenviarla.",
            whatToDo: "Revisa lo que envió el cliente.",
        },
        [PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE]: {
            whatHappened: "Las cabeceras de la respuesta del backend superaron el límite de tamaño.",
            whatToDo: "Busca una cookie o una cabecera generada demasiado grande.",
        },
        [PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE]: {
            whatHappened: "La respuesta del backend quedó a medias: la conexión se cerró antes de que terminara de llegar.",
            whatToDo: "Suele ser una caída del handler: mira el log del backend a esa hora.",
        },
        [PROXY_ERROR.HTTP_RESPONSE_TIMEOUT]: {
            whatHappened: "El backend no respondió en el plazo de --timeout. Es un timeout del proxy.",
            whatToDo: "Mira si tu código está lento o bloqueado en esa ruta.",
        },
        [PROXY_ERROR.PROXY_INTERNAL_ERROR]: {
            whatHappened: "El sistema no dejó que frevo abriera otra conexión: se agotaron los puertos o los archivos disponibles. El backend no tiene la culpa.",
            whatToDo: "Espera unos minutos o baja el ritmo de las peticiones: es habitual en una prueba de carga.",
        },
        [FREVO_ERROR.INTERNAL_ERROR]: {
            whatHappened: "Una excepción en el handler de frevo.",
            whatToDo: "El stack trace está en el log de frevo, con el mismo requestId.",
        },
    },
    causesByFault: {
        [SIMULATED_FAULT.ERROR]: {
            whatHappened: "El backend respondió, y frevo cambió su respuesta por un 500.",
            whatToDo: "Mira si el cliente mostró un error claro. La petición se atendió: repetir un POST puede guardar dos veces.",
        },
        [SIMULATED_FAULT.DROP]: {
            whatHappened: "El backend respondió, y frevo fingió que la conexión se había cortado antes.",
            whatToDo: "Mira cómo reaccionó el cliente al 502. La petición se atendió: repetir un POST puede guardar dos veces.",
        },
        [SIMULATED_FAULT.CUT]: {
            whatHappened: "frevo cortó el cuerpo de la respuesta a la mitad, cuando el estado ya se había enviado.",
            whatToDo: "Mira si el cliente notó que la respuesta llegó incompleta, aun con un estado de éxito.",
        },
    },
};
