import type { LocalizedText } from "../shared/localized-text.js";

// Um caminho sem rota, e as que existem.
interface UnroutedTarget {
    target: string;
    prefixes: string;
}

// O que o proxy diz sobre os backends, as rotas e os limites, no log e no corpo das respostas que ele mesmo gera.
export const PROXY_MESSAGES = {
    invalidBackendAddress: (text: string): LocalizedText => ({
        "pt-BR": `Endereço do backend inválido: "${text}". Use, por exemplo, localhost:3000`,
        en: `Invalid backend address: "${text}". Use, for example, localhost:3000`,
        es: `Dirección del backend no válida: "${text}". Usa, por ejemplo, localhost:3000`,
    }),
    unsupportedScheme: (text: string): LocalizedText => ({
        "pt-BR": `Só backends HTTP são suportados por enquanto: "${text}"`,
        en: `Only HTTP backends are supported for now: "${text}"`,
        es: `Por ahora solo se admiten backends HTTP: "${text}"`,
    }),
    backendWithPath: (text: string): LocalizedText => ({
        "pt-BR": `Informe só o host e a porta do backend, sem caminho: "${text}"`,
        en: `Give only the host and port of the backend, without a path: "${text}"`,
        es: `Indica solo el host y el puerto del backend, sin ruta: "${text}"`,
    }),
    invalidPrefix: (text: string): LocalizedText => ({
        "pt-BR": `Prefixo inválido: "${text}". Use um caminho como /api`,
        en: `Invalid prefix: "${text}". Use a path such as /api`,
        es: `Prefijo no válido: "${text}". Usa una ruta como /api`,
    }),
    unknownStrategy: (name: string, known: readonly string[]): LocalizedText => ({
        "pt-BR": `Estratégia de balanceamento desconhecida: "${name}". Use ${known.join(" ou ")}`,
        en: `Unknown balancing strategy: "${name}". Use ${known.join(" or ")}`,
        es: `Estrategia de balanceo desconocida: "${name}". Usa ${known.join(" o ")}`,
    }),
    invalidRateLimit: (text: string): LocalizedText => ({
        "pt-BR": `Limite inválido: "${text}". Use requisições por segundo ou por minuto, como 10/s ou 600/m`,
        en: `Invalid limit: "${text}". Use requests per second or per minute, such as 10/s or 600/m`,
        es: `Límite no válido: "${text}". Usa peticiones por segundo o por minuto, como 10/s o 600/m`,
    }),
    tooManyRequests: (capacity: number, retryAfterSeconds: number): LocalizedText => ({
        "pt-BR":
            `O frevo recusou a requisição antes de encaminhá-la: o limite de requisições (${capacity} de uma vez) ` +
            `foi atingido. Tente de novo em ${retryAfterSeconds} s`,
        en:
            `frevo refused the request before forwarding it: the request limit (${capacity} at once) ` +
            `was reached. Try again in ${retryAfterSeconds} s`,
        es:
            `frevo rechazó la petición antes de reenviarla: se alcanzó el límite de peticiones (${capacity} a la vez). ` +
            `Inténtalo de nuevo en ${retryAfterSeconds} s`,
    }),
    noRoute: ({ target, prefixes }: UnroutedTarget): LocalizedText => ({
        "pt-BR":
            `Nenhuma rota do frevo atende "${target}", e a requisição não chegou a nenhum backend. ` +
            `As rotas são: ${prefixes}. Para receber o resto, declare a rota "/"`,
        en:
            `No frevo route serves "${target}", and the request did not reach any backend. ` +
            `The routes are: ${prefixes}. To receive the rest, declare the "/" route`,
        es:
            `Ninguna ruta de frevo atiende "${target}", y la petición no llegó a ningún backend. ` +
            `Las rutas son: ${prefixes}. Para recibir el resto, declara la ruta "/"`,
    }),
    // A linha do log de uma resposta que o próprio proxy gerou.
    generatedResponse: (status: number, explanation: LocalizedText): LocalizedText => ({
        "pt-BR": `Resposta ${status} do proxy: ${explanation["pt-BR"]}`,
        en: `${status} response from the proxy: ${explanation.en}`,
        es: `Respuesta ${status} del proxy: ${explanation.es}`,
    }),
    noBackendAvailable: {
        "pt-BR": "Nenhum backend está disponível para atender a requisição:",
        en: "No backend is available to handle the request:",
        es: "Ningún backend está disponible para atender la petición:",
    },
    leftRotation: (reason: LocalizedText): LocalizedText => ({
        "pt-BR": `Fora do rodízio. ${reason["pt-BR"]}`,
        en: `Out of rotation. ${reason.en}`,
        es: `Fuera de la rotación. ${reason.es}`,
    }),
    rejoinedRotation: (authority: string): LocalizedText => ({
        "pt-BR": `O backend em ${authority} voltou ao rodízio`,
        en: `The backend at ${authority} is back in rotation`,
        es: `El backend en ${authority} volvió a la rotación`,
    }),
    outOfResources: (authority: string, code: string): LocalizedText => ({
        "pt-BR": `O sistema não deixou o frevo abrir mais uma conexão com o backend em ${authority} (${code}): as portas ou os arquivos disponíveis acabaram, o que costuma acontecer num teste de carga. Espere alguns minutos ou reduza o ritmo das requisições`,
        en: `The system did not let frevo open another connection to the backend at ${authority} (${code}): it ran out of ports or files, which usually happens in a load test. Wait a few minutes or lower the request rate`,
        es: `El sistema no dejó que frevo abriera otra conexión con el backend en ${authority} (${code}): se agotaron los puertos o los archivos disponibles, algo habitual en una prueba de carga. Espera unos minutos o baja el ritmo de las peticiones`,
    }),
    // Cada problema abaixo completa a frase que começa aqui.
    backendFailure: (authority: string, problem: LocalizedText): LocalizedText => ({
        "pt-BR": `O backend em ${authority} ${problem["pt-BR"]}`,
        en: `The backend at ${authority} ${problem.en}`,
        es: `El backend en ${authority} ${problem.es}`,
    }),
    connectionRefused: {
        "pt-BR": "recusou a conexão. Confira se ele está rodando e ouvindo nessa porta",
        en: "refused the connection. Check that it is running and listening on that port",
        es: "rechazó la conexión. Revisa que esté en ejecución y escuchando en ese puerto",
    },
    hostNotFound: {
        "pt-BR": "não foi encontrado. Confira o nome do host",
        en: "was not found. Check the host name",
        es: "no se encontró. Revisa el nombre del host",
    },
    connectionReset: {
        "pt-BR": "derrubou a conexão antes de terminar a resposta",
        en: "dropped the connection before finishing the response",
        es: "cortó la conexión antes de terminar la respuesta",
    },
    connectionFailed: (cause: string): LocalizedText => ({
        "pt-BR": `falhou: ${cause}`,
        en: `failed: ${cause}`,
        es: `falló: ${cause}`,
    }),
    unreadableResponse: (cause: LocalizedText): LocalizedText => ({
        "pt-BR": `enviou uma resposta que o frevo não conseguiu ler. ${cause["pt-BR"]}`,
        en: `sent a response that frevo could not read. ${cause.en}`,
        es: `envió una respuesta que frevo no pudo leer. ${cause.es}`,
    }),
    truncatedResponse: {
        "pt-BR": "fechou a conexão antes de terminar a resposta",
        en: "closed the connection before finishing the response",
        es: "cerró la conexión antes de terminar la respuesta",
    },
    closedWithoutResponse: {
        "pt-BR": "fechou a conexão sem responder",
        en: "closed the connection without responding",
        es: "cerró la conexión sin responder",
    },
    responseTimeout: (timeoutMs: number): LocalizedText => ({
        "pt-BR": `ficou ${timeoutMs} ms sem começar a responder`,
        en: `went ${timeoutMs} ms without starting to respond`,
        es: `pasó ${timeoutMs} ms sin empezar a responder`,
    }),
    connectTimeout: (timeoutMs: number): LocalizedText => ({
        "pt-BR": `não aceitou a conexão em ${timeoutMs} ms`,
        en: `did not accept the connection within ${timeoutMs} ms`,
        es: `no aceptó la conexión en ${timeoutMs} ms`,
    }),
};
