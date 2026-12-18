import type { Localized } from "@frevo/events";
import type { ProtocolError } from "./http/parse-result.js";
import type { LocalizedText } from "./shared/localized-text.js";

// Uma rota como a partida a anuncia; sem o prefixo quando ela recebe tudo.
interface AnnouncedRoute {
    prefix: string | undefined;
    addresses: string;
    rewriteTo: string | undefined;
    strategy: string;
}

// "Encaminhando /api para http://localhost:3000, como /v1 (round-robin)", com o prefixo e a reescrita só quando existem.
export const FORWARDING_PHRASES: Localized<(route: AnnouncedRoute) => string> = {
    "pt-BR": ({ prefix, addresses, rewriteTo, strategy }) =>
        `Encaminhando${prefix ? ` ${prefix}` : ""} para ${addresses}${rewriteTo ? `, como ${rewriteTo}` : ""} (${strategy})`,
    en: ({ prefix, addresses, rewriteTo, strategy }) =>
        `Forwarding${prefix ? ` ${prefix}` : ""} to ${addresses}${rewriteTo ? `, as ${rewriteTo}` : ""} (${strategy})`,
    es: ({ prefix, addresses, rewriteTo, strategy }) =>
        `Reenviando${prefix ? ` ${prefix}` : ""} a ${addresses}${rewriteTo ? `, como ${rewriteTo}` : ""} (${strategy})`,
};

// O que o processo diz de si mesmo, da linha de comando ao encerramento, e o que cada conexão conta ao log.
export const FREVO_MESSAGES = {
    unknownFlag: (flag: string, usage: LocalizedText): LocalizedText => ({
        "pt-BR": `Opção desconhecida: "${flag}". ${usage["pt-BR"]}`,
        en: `Unknown option: "${flag}". ${usage.en}`,
        es: `Opción desconocida: "${flag}". ${usage.es}`,
    }),
    unexpectedArgument: (argument: string): LocalizedText => ({
        "pt-BR": `Argumento inesperado: "${argument}". Para encaminhar a um backend, use --target ${argument}`,
        en: `Unexpected argument: "${argument}". To forward to a backend, use --target ${argument}`,
        es: `Argumento inesperado: "${argument}". Para reenviar a un backend, usa --target ${argument}`,
    }),
    missingValue: (flag: string, usage: LocalizedText): LocalizedText => ({
        "pt-BR": `Falta o valor depois de --${flag}. ${usage["pt-BR"]}`,
        en: `Missing value after --${flag}. ${usage.en}`,
        es: `Falta el valor después de --${flag}. ${usage.es}`,
    }),
    configRead: (fileName: string): LocalizedText => ({
        "pt-BR": `Configuração lida de ${fileName}`,
        en: `Configuration read from ${fileName}`,
        es: `Configuración leída de ${fileName}`,
    }),
    configReadWithProfile: (fileName: string, profile: string): LocalizedText => ({
        "pt-BR": `Configuração lida de ${fileName}, perfil ${profile}`,
        en: `Configuration read from ${fileName}, profile ${profile}`,
        es: `Configuración leída de ${fileName}, perfil ${profile}`,
    }),
    applicationMode: {
        "pt-BR": "Sem backend, o frevo atende só as próprias rotas de exemplo. Para encaminhar: --target localhost:3000",
        en: "Without a backend, frevo only serves its own sample routes. To forward: --target localhost:3000",
        es: "Sin un backend, frevo solo atiende sus propias rutas de ejemplo. Para reenviar: --target localhost:3000",
    },
    listening: (port: number): LocalizedText => ({
        "pt-BR": `Ouvindo na porta ${port}`,
        en: `Listening on port ${port}`,
        es: `Escuchando en el puerto ${port}`,
    }),
    chaosEnabled: (parameters: string): LocalizedText => ({
        "pt-BR": `Chaos ligado, com problemas provocados pelo frevo: ${parameters}`,
        en: `Chaos is on, with problems caused by frevo: ${parameters}`,
        es: `Chaos activado, con problemas provocados por frevo: ${parameters}`,
    }),
    // O erro mais comum da partida: outro programa, ou outro frevo, na porta.
    portInUse: (port: number): LocalizedText => ({
        "pt-BR": `O frevo não conseguiu abrir a porta ${port}: ela já está em uso. Escolha outra com --port`,
        en: `frevo could not open port ${port}: it is already in use. Choose another with --port`,
        es: `frevo no pudo abrir el puerto ${port}: ya está en uso. Elige otro con --port`,
    }),
    listenFailure: (port: number, cause: string): LocalizedText => ({
        "pt-BR": `O frevo não conseguiu abrir a porta ${port}: ${cause}. Escolha outra com --port`,
        en: `frevo could not open port ${port}: ${cause}. Choose another with --port`,
        es: `frevo no pudo abrir el puerto ${port}: ${cause}. Elige otro con --port`,
    }),
    shuttingDown: (deadlineMs: number): LocalizedText => ({
        "pt-BR": `Encerrando: as requisições em andamento têm ${deadlineMs} ms para terminar (Ctrl+C de novo encerra na hora)`,
        en: `Shutting down: requests in progress have ${deadlineMs} ms to finish (Ctrl+C again stops right away)`,
        es: `Cerrando: las peticiones en curso tienen ${deadlineMs} ms para terminar (otro Ctrl+C cierra al instante)`,
    }),
    shutDownCleanly: {
        "pt-BR": "Encerrado, sem interromper nenhuma requisição",
        en: "Shut down, without interrupting any request",
        es: "Cerrado, sin interrumpir ninguna petición",
    },
    shutDownByCutting: (cutCount: number): LocalizedText => ({
        "pt-BR": `Encerrado no fim do prazo, cortando as conexões ainda abertas: ${cutCount}`,
        en: `Shut down at the deadline, cutting the connections still open: ${cutCount}`,
        es: `Cerrado al final del plazo, cortando las conexiones aún abiertas: ${cutCount}`,
    }),
    newConnection: (client: string): LocalizedText => ({
        "pt-BR": `Nova conexão de ${client}`,
        en: `New connection from ${client}`,
        es: `Nueva conexión de ${client}`,
    }),
    clientSocketError: (client: string, cause: string): LocalizedText => ({
        "pt-BR": `Erro no socket do cliente ${client}: ${cause}`,
        en: `Error on the socket of client ${client}: ${cause}`,
        es: `Error en el socket del cliente ${client}: ${cause}`,
    }),
    clientClosed: (client: string): LocalizedText => ({
        "pt-BR": `O cliente ${client} encerrou a conexão`,
        en: `Client ${client} closed the connection`,
        es: `El cliente ${client} cerró la conexión`,
    }),
    requestFailed: (client: string): LocalizedText => ({
        "pt-BR": `Falha ao atender a requisição de ${client}`,
        en: `Failed to handle the request from ${client}`,
        es: `Fallo al atender la petición de ${client}`,
    }),
    requestRefused: (client: string, { status, message }: ProtocolError): LocalizedText => ({
        "pt-BR": `Requisição de ${client} recusada com ${status}: ${message["pt-BR"]}`,
        en: `Request from ${client} refused with ${status}: ${message.en}`,
        es: `Petición de ${client} rechazada con ${status}: ${message.es}`,
    }),
    responseAborted: (client: string): LocalizedText => ({
        "pt-BR": `Conexão com ${client} abortada no meio da resposta`,
        en: `Connection with ${client} aborted in the middle of the response`,
        es: `Conexión con ${client} abortada a mitad de la respuesta`,
    }),
};
