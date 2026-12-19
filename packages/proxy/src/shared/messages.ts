import type { LocalizedText } from "./localized-text.js";

// O que os utilitários respondem a um valor que não entenderam.
export const SHARED_MESSAGES = {
    invalidByteSize: (text: string): LocalizedText => ({
        "pt-BR": `Tamanho inválido: "${text}". Use um número com kb ou mb, como 512kb ou 10mb`,
        en: `Invalid size: "${text}". Use a number with kb or mb, such as 512kb or 10mb`,
        es: `Tamaño no válido: "${text}". Usa un número con kb o mb, como 512kb o 10mb`,
    }),
    invalidDuration: (text: string): LocalizedText => ({
        "pt-BR": `Duração inválida: "${text}". Use um número com ms, s ou m, como 500ms, 30s ou 5m`,
        en: `Invalid duration: "${text}". Use a number with ms, s or m, such as 500ms, 30s or 5m`,
        es: `Duración no válida: "${text}". Usa un número con ms, s o m, como 500ms, 30s o 5m`,
    }),
    durationTooLong: (text: string, maxMs: number): LocalizedText => ({
        "pt-BR": `Duração longa demais: "${text}". O máximo é ${maxMs} ms, cerca de 24 dias`,
        en: `Duration too long: "${text}". The maximum is ${maxMs} ms, about 24 days`,
        es: `Duración demasiado larga: "${text}". El máximo es ${maxMs} ms, unos 24 días`,
    }),
    invalidIpAddress: (text: string): LocalizedText => ({
        "pt-BR": `Endereço IP inválido: "${text}". Use, por exemplo, 127.0.0.1 ou 0.0.0.0`,
        en: `Invalid IP address: "${text}". Use, for example, 127.0.0.1 or 0.0.0.0`,
        es: `Dirección IP no válida: "${text}". Usa, por ejemplo, 127.0.0.1 o 0.0.0.0`,
    }),
    invalidFlag: (text: string): LocalizedText => ({
        "pt-BR": `Valor inválido: "${text}". Use true ou false`,
        en: `Invalid value: "${text}". Use true or false`,
        es: `Valor no válido: "${text}". Usa true o false`,
    }),
    invalidPort: (text: string, maxPort: number): LocalizedText => ({
        "pt-BR": `Porta inválida: "${text}". Use um número de 1 a ${maxPort}`,
        en: `Invalid port: "${text}". Use a number from 1 to ${maxPort}`,
        es: `Puerto no válido: "${text}". Usa un número del 1 al ${maxPort}`,
    }),
    unknownLanguage: (text: string): LocalizedText => ({
        "pt-BR": `Idioma desconhecido: "${text}". Use pt-BR, en ou es`,
        en: `Unknown language: "${text}". Use pt-BR, en or es`,
        es: `Idioma desconocido: "${text}". Usa pt-BR, en o es`,
    }),
    unknownLogLevel: (text: string, names: readonly string[]): LocalizedText => ({
        "pt-BR": `Nível de log desconhecido: "${text}". Use ${names.join(", ")}`,
        en: `Unknown log level: "${text}". Use ${names.join(", ")}`,
        es: `Nivel de log desconocido: "${text}". Usa ${names.join(", ")}`,
    }),
    unknownLogFormat: (text: string, names: readonly string[]): LocalizedText => ({
        "pt-BR": `Formato de log desconhecido: "${text}". Use ${names.join(" ou ")}`,
        en: `Unknown log format: "${text}". Use ${names.join(" or ")}`,
        es: `Formato de log desconocido: "${text}". Usa ${names.join(" o ")}`,
    }),
};
