import type { LocalizedText } from "../shared/localized-text.js";

// Um caminho que existe, mas não com esse método.
interface DisallowedRequest {
    method: string;
    target: string;
    allow: string;
}

// O que o frevo diz sobre uma mensagem HTTP que não aceitou, do cliente ou do backend, e sobre o que não encontrou.
export const HTTP_MESSAGES = {
    requestTimeout: {
        "pt-BR": "A requisição não chegou completa dentro do prazo",
        en: "The request did not arrive in full in time",
        es: "La petición no llegó completa dentro del plazo",
    },
    headTooLarge: (maxBytes: number): LocalizedText => ({
        "pt-BR": `A cabeça da mensagem excede o limite de ${maxBytes} bytes`,
        en: `The message head exceeds the limit of ${maxBytes} bytes`,
        es: `La cabecera del mensaje supera el límite de ${maxBytes} bytes`,
    }),
    strayLineBreak: {
        "pt-BR": "A cabeça da mensagem tem uma quebra de linha solta (CR ou LF sozinho) ou um caractere nulo",
        en: "The message head has a stray line break (a lone CR or LF) or a null character",
        es: "La cabecera del mensaje tiene un salto de línea suelto (CR o LF solo) o un carácter nulo",
    },
    bodyTooLarge: (maxBytes: number): LocalizedText => ({
        "pt-BR": `O corpo excede o limite de ${maxBytes} bytes`,
        en: `The body exceeds the limit of ${maxBytes} bytes`,
        es: `El cuerpo supera el límite de ${maxBytes} bytes`,
    }),
    headerWithoutColon: (line: string): LocalizedText => ({
        "pt-BR": `Cabeçalho sem ":": "${line}"`,
        en: `Header without ":": "${line}"`,
        es: `Cabecera sin ":": "${line}"`,
    }),
    invalidHeaderName: (name: string): LocalizedText => ({
        "pt-BR": `Nome de cabeçalho inválido: "${name}"`,
        en: `Invalid header name: "${name}"`,
        es: `Nombre de cabecera no válido: "${name}"`,
    }),
    missingHost: {
        "pt-BR": "Cabeçalho Host ausente, obrigatório a partir do HTTP/1.1",
        en: "Missing Host header, required since HTTP/1.1",
        es: "Falta la cabecera Host, obligatoria desde HTTP/1.1",
    },
    repeatedHost: {
        "pt-BR": "Cabeçalho Host repetido",
        en: "Repeated Host header",
        es: "Cabecera Host repetida",
    },
    malformedRequestLine: (line: string): LocalizedText => ({
        "pt-BR": `Request line malformatada: "${line}"`,
        en: `Malformed request line: "${line}"`,
        es: `Request line mal formada: "${line}"`,
    }),
    malformedStatusLine: (line: string): LocalizedText => ({
        "pt-BR": `Status line malformatada: "${line}"`,
        en: `Malformed status line: "${line}"`,
        es: `Status line mal formada: "${line}"`,
    }),
    invalidMethod: (method: string): LocalizedText => ({
        "pt-BR": `Método inválido: "${method}"`,
        en: `Invalid method: "${method}"`,
        es: `Método no válido: "${method}"`,
    }),
    unsupportedMethod: (method: string): LocalizedText => ({
        "pt-BR": `Método não implementado: "${method}"`,
        en: `Method not implemented: "${method}"`,
        es: `Método no implementado: "${method}"`,
    }),
    invalidVersion: (version: string): LocalizedText => ({
        "pt-BR": `Versão HTTP inválida: "${version}"`,
        en: `Invalid HTTP version: "${version}"`,
        es: `Versión de HTTP no válida: "${version}"`,
    }),
    unsupportedVersion: (version: string): LocalizedText => ({
        "pt-BR": `Versão HTTP não suportada: "${version}"`,
        en: `Unsupported HTTP version: "${version}"`,
        es: `Versión de HTTP no admitida: "${version}"`,
    }),
    targetOutsideOriginForm: (target: string): LocalizedText => ({
        "pt-BR": `Alvo fora da forma de origem: "${target}"`,
        en: `Target not in origin form: "${target}"`,
        es: `El destino no está en la forma de origen: "${target}"`,
    }),
    invalidPercentEncoding: (path: string): LocalizedText => ({
        "pt-BR": `Codificação percentual inválida no caminho: "${path}"`,
        en: `Invalid percent-encoding in the path: "${path}"`,
        es: `Codificación porcentual no válida en la ruta: "${path}"`,
    }),
    invalidContentLength: (value: string): LocalizedText => ({
        "pt-BR": `Content-Length inválido: "${value}"`,
        en: `Invalid Content-Length: "${value}"`,
        es: `Content-Length no válido: "${value}"`,
    }),
    transferEncodingInHttp10: {
        "pt-BR": "Transfer-Encoding não é permitido em HTTP/1.0",
        en: "Transfer-Encoding is not allowed in HTTP/1.0",
        es: "Transfer-Encoding no está permitido en HTTP/1.0",
    },
    bothFramingsInRequest: {
        "pt-BR": "Transfer-Encoding e Content-Length na mesma requisição",
        en: "Transfer-Encoding and Content-Length in the same request",
        es: "Transfer-Encoding y Content-Length en la misma petición",
    },
    bothFramingsInResponse: {
        "pt-BR": "Transfer-Encoding e Content-Length na mesma resposta",
        en: "Transfer-Encoding and Content-Length in the same response",
        es: "Transfer-Encoding y Content-Length en la misma respuesta",
    },
    chunkedNotLast: {
        "pt-BR": "Transfer-Encoding sem chunked como última codificação",
        en: "Transfer-Encoding without chunked as the last coding",
        es: "Transfer-Encoding sin chunked como última codificación",
    },
    codingBeforeChunked: {
        "pt-BR": "Codificação de transferência antes do chunked não suportada",
        en: "Transfer coding before chunked is not supported",
        es: "No se admite una codificación de transferencia antes de chunked",
    },
    unsupportedResponseCoding: (transferEncoding: string): LocalizedText => ({
        "pt-BR": `Transfer-Encoding não suportado na resposta: "${transferEncoding}"`,
        en: `Unsupported Transfer-Encoding in the response: "${transferEncoding}"`,
        es: `Transfer-Encoding no admitido en la respuesta: "${transferEncoding}"`,
    }),
    informationalResponse: (status: number): LocalizedText => ({
        "pt-BR": `Resposta informativa (${status}) não suportada`,
        en: `Informational response (${status}) not supported`,
        es: `Respuesta informativa (${status}) no admitida`,
    }),
    invalidChunkSize: (line: string): LocalizedText => ({
        "pt-BR": `Linha de tamanho de chunk inválida: "${line}"`,
        en: `Invalid chunk size line: "${line}"`,
        es: `Línea de tamaño de chunk no válida: "${line}"`,
    }),
    missingChunkTerminator: {
        "pt-BR": "Os dados do chunk não terminam com CRLF no tamanho anunciado",
        en: "The chunk data does not end with CRLF at the announced size",
        es: "Los datos del chunk no terminan con CRLF en el tamaño anunciado",
    },
    chunkFramingTooLong: (maxBytes: number): LocalizedText => ({
        "pt-BR": `A linha de tamanho ou os trailers do chunk passam de ${maxBytes} bytes sem terminar`,
        en: `The chunk size line or the trailers exceed ${maxBytes} bytes without ending`,
        es: `La línea de tamaño o los trailers del chunk superan los ${maxBytes} bytes sin terminar`,
    }),
    routeNotFound: (target: string): LocalizedText => ({
        "pt-BR": `Rota não encontrada: ${target}`,
        en: `Route not found: ${target}`,
        es: `Ruta no encontrada: ${target}`,
    }),
    methodNotAllowed: ({ method, target, allow }: DisallowedRequest): LocalizedText => ({
        "pt-BR": `Método ${method} não permitido em ${target}; use: ${allow}`,
        en: `Method ${method} not allowed on ${target}; use: ${allow}`,
        es: `Método ${method} no permitido en ${target}; usa: ${allow}`,
    }),
    fileNotFound: {
        "pt-BR": "Arquivo não encontrado",
        en: "File not found",
        es: "Archivo no encontrado",
    },
    internalError: {
        "pt-BR": "Erro interno ao atender a requisição",
        en: "Internal error while handling the request",
        es: "Error interno al atender la petición",
    },
    bodySizeMismatch: (sentBytes: number, announcedBytes: number): LocalizedText => ({
        "pt-BR": `Corpo com ${sentBytes} bytes, mas o Content-Length anunciou ${announcedBytes}`,
        en: `Body with ${sentBytes} bytes, but the Content-Length announced ${announcedBytes}`,
        es: `Cuerpo con ${sentBytes} bytes, pero el Content-Length anunció ${announcedBytes}`,
    }),
    closedBeforeBodyEnd: {
        "pt-BR": "A conexão foi fechada antes de o corpo terminar de ser enviado",
        en: "The connection was closed before the whole body was sent",
        es: "La conexión se cerró antes de que terminara de enviarse el cuerpo",
    },
};
