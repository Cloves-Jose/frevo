import { FREVO_ERROR, PROXY_ERROR, RESPONSE_ORIGIN, type ExchangeError, type ExchangeErrorType, type ResponseOrigin } from "@frevo/events";

// O que aconteceu e o que fazer, e o status cuja página do MDN aprofunda o assunto.
export interface ErrorExplanation {
    text: string;
    referenceStatus: number;
}

const MDN_STATUS_URL = "https://developer.mozilla.org/pt-BR/docs/Web/HTTP/Status/";

// De onde veio a falha, antes da explicação: a primeira pergunta de quem vê um erro é se ele é do próprio código.
export const ORIGIN_VERDICTS: Record<ResponseOrigin, string> = {
    [RESPONSE_ORIGIN.PROXY]: "Gerado pelo proxy, não pelo seu código",
    [RESPONSE_ORIGIN.CONNECTION]: "Recusado pelo frevo antes de chegar ao seu código",
    [RESPONSE_ORIGIN.APPLICATION]: "Falha nas rotas da aplicação do frevo",
    [RESPONSE_ORIGIN.BACKEND]: "Falha na resposta do seu backend",
};

// O status decide quando ele já diz o caso: as recusas da conexão, que têm todas o mesmo tipo, e o 503, que leva o
// tipo da falha que tirou o último backend do rodízio, mas significa que nenhum estava de pé.
const EXPLANATIONS_BY_STATUS: Readonly<Partial<Record<number, ErrorExplanation>>> = {
    400: {
        text: "A requisição chegou malformada, e o frevo não conseguiu entendê-la. Confira a primeira linha e os cabeçalhos que o cliente enviou.",
        referenceStatus: 400,
    },
    408: {
        text: "A requisição não terminou de chegar no prazo. O cliente parou de enviar no meio, ou a rede está lenta.",
        referenceStatus: 408,
    },
    413: {
        text: "O corpo da requisição passou do limite de tamanho do frevo. Uploads grandes ainda não passam por ele.",
        referenceStatus: 413,
    },
    431: {
        text: "Os cabeçalhos da requisição passaram do limite de tamanho do frevo. Costuma ser um cookie grande demais.",
        referenceStatus: 431,
    },
    501: { text: "A requisição usa um método ou uma codificação que o frevo não suporta.", referenceStatus: 501 },
    503: {
        text: "Nenhum backend estava de pé para receber a requisição: todos saíram do rodízio. Veja o estado deles ao lado.",
        referenceStatus: 503,
    },
    505: { text: "A requisição usa uma versão do HTTP que o frevo não suporta.", referenceStatus: 505 },
};

const EXPLANATIONS_BY_TYPE: Record<ExchangeErrorType, ErrorExplanation> = {
    [PROXY_ERROR.CONNECTION_REFUSED]: {
        text: "O backend recusou a conexão: nada estava ouvindo na porta dele. Confira se ele está rodando e se a porta é a do --target.",
        referenceStatus: 502,
    },
    [PROXY_ERROR.CONNECTION_TERMINATED]: {
        text: "O backend derrubou a conexão antes de responder. Costuma ser um crash no handler: veja o log do backend nesse horário.",
        referenceStatus: 502,
    },
    [PROXY_ERROR.CONNECTION_TIMEOUT]: {
        text: "O backend não aceitou a conexão no prazo. Ele pode estar travado, sobrecarregado ou atrás de um firewall que descarta os pacotes.",
        referenceStatus: 504,
    },
    [PROXY_ERROR.DESTINATION_UNAVAILABLE]: {
        text: "Nenhum backend estava de pé para receber a requisição. Veja o estado deles ao lado.",
        referenceStatus: 503,
    },
    [PROXY_ERROR.DNS_ERROR]: {
        text: "O nome do backend não foi encontrado no DNS. Confira o host no --target.",
        referenceStatus: 502,
    },
    [PROXY_ERROR.HTTP_PROTOCOL_ERROR]: {
        text: "O backend respondeu algo que não é HTTP válido. Confira se a porta do --target é a do servidor HTTP, e não a de outro serviço.",
        referenceStatus: 502,
    },
    [PROXY_ERROR.HTTP_REQUEST_DENIED]: {
        text: "O cliente passou do limite do --rate-limit. Ele pode tentar de novo depois do tempo indicado no Retry-After.",
        referenceStatus: 429,
    },
    [PROXY_ERROR.HTTP_REQUEST_ERROR]: {
        text: "O frevo recusou a requisição antes de encaminhá-la.",
        referenceStatus: 400,
    },
    [PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE]: {
        text: "Os cabeçalhos da resposta do backend passaram do limite de tamanho. Costuma ser um cookie ou um cabeçalho gerado grande demais.",
        referenceStatus: 502,
    },
    [PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE]: {
        // O proxy usa o mesmo tipo quando a conexão fecha antes da cabeça (502) e no meio do corpo (o status já enviado).
        text: "A resposta do backend parou antes do fim: a conexão fechou antes de ela terminar de chegar. Costuma ser um crash no handler: veja o log do backend nesse horário.",
        referenceStatus: 502,
    },
    [PROXY_ERROR.HTTP_RESPONSE_TIMEOUT]: {
        text: "O backend não respondeu no prazo do --timeout. É um timeout do proxy: o seu código pode estar lento ou travado nessa rota.",
        referenceStatus: 504,
    },
    [FREVO_ERROR.INTERNAL_ERROR]: {
        text: "Uma exceção no handler do frevo. O stack trace está no log do frevo, com o mesmo requestId.",
        referenceStatus: 500,
    },
};

export function explainError(error: ExchangeError): ErrorExplanation {
    return EXPLANATIONS_BY_STATUS[error.status] ?? EXPLANATIONS_BY_TYPE[error.type];
}

export function referenceUrlOf(explanation: ErrorExplanation): string {
    return `${MDN_STATUS_URL}${explanation.referenceStatus}`;
}
