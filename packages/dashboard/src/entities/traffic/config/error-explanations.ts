import {
    FREVO_ERROR,
    PROXY_ERROR,
    RESPONSE_ORIGIN,
    SIMULATED_FAULT,
    type ExchangeError,
    type ExchangeErrorType,
    type FailedExchange,
    type ResponseOrigin,
    type SimulatedFault,
} from "@frevo/events";

// De quem é a falha, o que aconteceu, o que fazer, e o status cuja página do MDN aprofunda o assunto.
export interface ErrorExplanation extends CauseExplanation {
    verdict: string;
}

interface CauseExplanation {
    whatHappened: string;
    whatToDo: string;
    referenceStatus: number;
    // A causa está no log do backend: a tela de detalhe diz com o que procurá-la.
    loggedByBackend?: true;
}

const MDN_STATUS_URL = "https://developer.mozilla.org/pt-BR/docs/Web/HTTP/Status/";

// De onde veio a falha, antes da explicação: a primeira pergunta de quem vê um erro é se ele é do próprio código.
const ORIGIN_VERDICTS: Record<ResponseOrigin, string> = {
    [RESPONSE_ORIGIN.PROXY]: "Gerado pelo proxy, não pelo seu código",
    [RESPONSE_ORIGIN.CONNECTION]: "Recusado pelo frevo antes de chegar ao seu código",
    [RESPONSE_ORIGIN.APPLICATION]: "Falha nas rotas da aplicação do frevo",
    [RESPONSE_ORIGIN.BACKEND]: "Falha na resposta do seu backend",
};

// O status decide quando ele já diz o caso: as recusas da conexão, que têm todas o mesmo tipo, e o 503, que leva o
// tipo da falha que tirou o último backend do rodízio, mas significa que nenhum estava de pé.
const EXPLANATIONS_BY_STATUS: Readonly<Partial<Record<number, CauseExplanation>>> = {
    400: {
        whatHappened: "A requisição chegou malformada, e o frevo não conseguiu entendê-la.",
        whatToDo: "Confira a primeira linha e os cabeçalhos que o cliente enviou.",
        referenceStatus: 400,
    },
    408: {
        whatHappened: "A requisição não terminou de chegar no prazo.",
        whatToDo: "Confira se o cliente envia o corpo inteiro: ele parou no meio, ou a rede está lenta.",
        referenceStatus: 408,
    },
    413: {
        whatHappened: "O corpo da requisição passou do limite de tamanho do frevo.",
        whatToDo: "Aumente o maxBody no frevo.config.ts, até 50mb, ou envie um corpo menor.",
        referenceStatus: 413,
    },
    431: {
        whatHappened: "Os cabeçalhos da requisição passaram do limite de tamanho do frevo.",
        whatToDo: "Procure um cookie grande demais, que é a causa mais comum.",
        referenceStatus: 431,
    },
    501: {
        whatHappened: "A requisição usa um método ou uma codificação que o frevo não suporta.",
        whatToDo: "Confira o método e o Transfer-Encoding que o cliente enviou.",
        referenceStatus: 501,
    },
    503: {
        whatHappened: "Nenhum backend estava de pé para receber a requisição: todos saíram do rodízio.",
        whatToDo: "Veja o estado deles na visão geral.",
        referenceStatus: 503,
    },
    505: {
        whatHappened: "A requisição usa uma versão do HTTP que o frevo não suporta.",
        whatToDo: "Configure o cliente para usar o HTTP/1.1.",
        referenceStatus: 505,
    },
};

const EXPLANATIONS_BY_TYPE: Record<ExchangeErrorType, CauseExplanation> = {
    [PROXY_ERROR.CONNECTION_REFUSED]: {
        whatHappened: "O backend recusou a conexão: nada estava ouvindo na porta dele.",
        whatToDo: "Confira se ele está rodando e se a porta é a do --target.",
        referenceStatus: 502,
    },
    [PROXY_ERROR.CONNECTION_TERMINATED]: {
        whatHappened: "O backend derrubou a conexão antes de responder.",
        whatToDo: "Costuma ser um crash no handler: veja o log do backend nesse horário.",
        referenceStatus: 502,
        loggedByBackend: true,
    },
    [PROXY_ERROR.CONNECTION_TIMEOUT]: {
        whatHappened: "O backend não aceitou a conexão no prazo.",
        whatToDo: "Confira se ele está travado, sobrecarregado ou atrás de um firewall que descarta os pacotes.",
        referenceStatus: 504,
    },
    [PROXY_ERROR.DESTINATION_NOT_FOUND]: {
        whatHappened: "Nenhuma rota do frevo atende esse caminho, e a requisição não chegou a nenhum backend.",
        whatToDo: 'Confira o caminho e o routes do frevo.config.ts. A rota "/" recebe o que as outras não atendem.',
        referenceStatus: 404,
    },
    [PROXY_ERROR.DESTINATION_UNAVAILABLE]: {
        whatHappened: "Nenhum backend estava de pé para receber a requisição.",
        whatToDo: "Veja o estado deles na visão geral.",
        referenceStatus: 503,
    },
    [PROXY_ERROR.DNS_ERROR]: {
        whatHappened: "O nome do backend não foi encontrado no DNS.",
        whatToDo: "Confira o host no --target.",
        referenceStatus: 502,
    },
    [PROXY_ERROR.HTTP_PROTOCOL_ERROR]: {
        whatHappened: "O backend respondeu algo que não é HTTP válido.",
        whatToDo: "Confira se a porta do --target é a do servidor HTTP, e não a de outro serviço.",
        referenceStatus: 502,
    },
    [PROXY_ERROR.HTTP_REQUEST_DENIED]: {
        whatHappened: "O cliente passou do limite do --rate-limit.",
        whatToDo: "Ele pode tentar de novo depois do tempo indicado no Retry-After.",
        referenceStatus: 429,
    },
    [PROXY_ERROR.HTTP_REQUEST_ERROR]: {
        whatHappened: "O frevo recusou a requisição antes de encaminhá-la.",
        whatToDo: "Confira o que o cliente enviou.",
        referenceStatus: 400,
    },
    [PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE]: {
        whatHappened: "Os cabeçalhos da resposta do backend passaram do limite de tamanho.",
        whatToDo: "Procure um cookie ou um cabeçalho gerado grande demais.",
        referenceStatus: 502,
    },
    [PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE]: {
        // O proxy usa o mesmo tipo quando a conexão fecha antes da cabeça (502) e no meio do corpo (o status já enviado).
        whatHappened: "A resposta do backend parou antes do fim: a conexão fechou antes de ela terminar de chegar.",
        whatToDo: "Costuma ser um crash no handler: veja o log do backend nesse horário.",
        referenceStatus: 502,
        loggedByBackend: true,
    },
    [PROXY_ERROR.HTTP_RESPONSE_TIMEOUT]: {
        whatHappened: "O backend não respondeu no prazo do --timeout. É um timeout do proxy.",
        whatToDo: "Veja se o seu código está lento ou travado nessa rota.",
        referenceStatus: 504,
        loggedByBackend: true,
    },
    [FREVO_ERROR.INTERNAL_ERROR]: {
        whatHappened: "Uma exceção no handler do frevo.",
        whatToDo: "O stack trace está no log do frevo, com o mesmo requestId.",
        referenceStatus: 500,
    },
};

const SIMULATED_VERDICT = "Simulado pelo frevo (--chaos): a falha não é do seu código";

// O backend respondeu de verdade, e o que interessa é a reação do cliente.
const EXPLANATIONS_BY_FAULT: Record<SimulatedFault, CauseExplanation> = {
    [SIMULATED_FAULT.ERROR]: {
        whatHappened: "O backend respondeu, e o frevo trocou a resposta dele por um 500.",
        whatToDo: "Veja se o cliente mostrou um erro claro. A requisição foi atendida: repetir um POST pode gravar duas vezes.",
        referenceStatus: 500,
    },
    [SIMULATED_FAULT.DROP]: {
        whatHappened: "O backend respondeu, e o frevo fingiu que a conexão com ele caiu antes disso.",
        whatToDo: "Veja como o cliente reagiu ao 502. A requisição foi atendida: repetir um POST pode gravar duas vezes.",
        referenceStatus: 502,
    },
    [SIMULATED_FAULT.CUT]: {
        whatHappened: "O frevo cortou o corpo da resposta no meio, depois de o status já ter saído.",
        whatToDo: "Veja se o cliente percebeu que a resposta veio incompleta, mesmo com um status de sucesso.",
        referenceStatus: 502,
    },
};

export function explainError({ error, chaos }: Pick<FailedExchange, "error" | "chaos">): ErrorExplanation {
    if (chaos?.fault !== undefined) return explainFault(chaos.fault);
    return { verdict: ORIGIN_VERDICTS[error.origin], ...explainCause(error) };
}

export function explainFault(fault: SimulatedFault): ErrorExplanation {
    return { verdict: SIMULATED_VERDICT, ...EXPLANATIONS_BY_FAULT[fault] };
}

function explainCause(error: ExchangeError): CauseExplanation {
    return EXPLANATIONS_BY_STATUS[error.status] ?? EXPLANATIONS_BY_TYPE[error.type];
}

export function referenceUrlOf(explanation: CauseExplanation): string {
    return `${MDN_STATUS_URL}${explanation.referenceStatus}`;
}
