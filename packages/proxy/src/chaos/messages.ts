import type { LocalizedText } from "../shared/localized-text.js";

// Os cenários prontos e os parâmetros que existem, para quem errou um deles.
interface ChaosVocabulary {
    scenarios: string;
    parameters: string;
}

export const CHAOS_MESSAGES = {
    usage: ({ scenarios, parameters }: ChaosVocabulary): LocalizedText => ({
        "pt-BR": `Use um cenário pronto (${scenarios}) ou os parâmetros ${parameters}, separados por vírgula, como latency=200ms,jitter=50ms,error=10%`,
        en: `Use a ready-made scenario (${scenarios}) or the parameters ${parameters}, separated by commas, such as latency=200ms,jitter=50ms,error=10%`,
        es: `Usa un escenario listo (${scenarios}) o los parámetros ${parameters}, separados por comas, como latency=200ms,jitter=50ms,error=10%`,
    }),
    invalidParameter: (text: string, usage: LocalizedText): LocalizedText => ({
        "pt-BR": `Parâmetro de chaos inválido: "${text}". ${usage["pt-BR"]}`,
        en: `Invalid chaos parameter: "${text}". ${usage.en}`,
        es: `Parámetro de chaos no válido: "${text}". ${usage.es}`,
    }),
    repeatedParameter: (usage: LocalizedText): LocalizedText => ({
        "pt-BR": `Parâmetro de chaos repetido. ${usage["pt-BR"]}`,
        en: `Repeated chaos parameter. ${usage.en}`,
        es: `Parámetro de chaos repetido. ${usage.es}`,
    }),
    jitterAboveLatency: (usage: LocalizedText): LocalizedText => ({
        "pt-BR": `O jitter não pode ser maior que a latência. ${usage["pt-BR"]}`,
        en: `The jitter cannot be greater than the latency. ${usage.en}`,
        es: `El jitter no puede ser mayor que la latencia. ${usage.es}`,
    }),
    latencyTooLong: {
        "pt-BR": "Latência longa demais: o máximo é 5m",
        en: "Latency too long: the maximum is 5m",
        es: "Latencia demasiado larga: el máximo es 5m",
    },
    faultsAboveTotal: (totalPercent: number): LocalizedText => ({
        "pt-BR": `As falhas somam ${totalPercent}%: cada resposta sofre no máximo uma, então a soma vai até 100%`,
        en: `The faults add up to ${totalPercent}%: each response suffers at most one, so the total goes up to 100%`,
        es: `Los fallos suman ${totalPercent}%: cada respuesta sufre como máximo uno, así que la suma llega hasta 100%`,
    }),
    invalidPercentage: (text: string): LocalizedText => ({
        "pt-BR": `Porcentagem inválida: "${text}". Use um número inteiro de 1% a 100%`,
        en: `Invalid percentage: "${text}". Use a whole number from 1% to 100%`,
        es: `Porcentaje no válido: "${text}". Usa un número entero de 1% a 100%`,
    }),
    simulatedError: {
        "pt-BR": "Erro 500 simulado pelo frevo (--chaos): o backend respondeu, e a resposta dele foi descartada",
        en: "500 error simulated by frevo (--chaos): the backend answered, and its response was discarded",
        es: "Error 500 simulado por frevo (--chaos): el backend respondió, y su respuesta se descartó",
    },
    simulatedDrop: {
        "pt-BR": "Queda do backend simulada pelo frevo (--chaos): o backend respondeu, e a resposta dele foi descartada",
        en: "Backend crash simulated by frevo (--chaos): the backend answered, and its response was discarded",
        es: "Caída del backend simulada por frevo (--chaos): el backend respondió, y su respuesta se descartó",
    },
    bodyCut: {
        "pt-BR": "Corpo cortado de propósito pelo chaos",
        en: "Body cut on purpose by chaos",
        es: "Cuerpo cortado a propósito por el chaos",
    },
};
