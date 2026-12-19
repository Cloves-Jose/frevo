import { FREVO_ERROR, PROXY_ERROR, RESPONSE_ORIGIN, SIMULATED_FAULT } from "@frevo/events";

import type { TrafficMessages } from "./traffic-messages";

export const PT_BR: TrafficMessages = {
    waitingForFrevo: "Aguardando o frevo.",
    inProgress: "em andamento",
    emptyRequest: "(requisição vazia)",
    client: "cliente",
    backend: "backend",
    failedPart: {
        "client-link": "A falha foi entre o cliente e o frevo.",
        frevo: "A falha foi no próprio frevo.",
        "backend-link": "A falha foi entre o frevo e o backend.",
    },
    verdicts: {
        [RESPONSE_ORIGIN.PROXY]: "Gerado pelo proxy, não pelo seu código",
        [RESPONSE_ORIGIN.CONNECTION]: "Recusado pelo frevo antes de chegar ao seu código",
        [RESPONSE_ORIGIN.APPLICATION]: "Falha nas rotas da aplicação do frevo",
        [RESPONSE_ORIGIN.BACKEND]: "Falha na resposta do seu backend",
    },
    simulatedVerdict: "Simulado pelo frevo (--chaos): a falha não é do seu código",
    causesByStatus: {
        400: {
            whatHappened: "A requisição chegou malformada, e o frevo não conseguiu entendê-la.",
            whatToDo: "Confira a primeira linha e os cabeçalhos que o cliente enviou.",
        },
        408: {
            whatHappened: "A requisição não terminou de chegar no prazo.",
            whatToDo: "Confira se o cliente envia o corpo inteiro: ele parou no meio, ou a rede está lenta.",
        },
        413: {
            whatHappened: "O corpo da requisição passou do limite de tamanho do frevo.",
            whatToDo: "Aumente o maxBody no frevo.config.ts, até 50mb, ou envie um corpo menor.",
        },
        431: {
            whatHappened: "Os cabeçalhos da requisição passaram do limite de tamanho do frevo.",
            whatToDo: "Procure um cookie grande demais, que é a causa mais comum.",
        },
        501: {
            whatHappened: "A requisição usa um método ou uma codificação que o frevo não suporta.",
            whatToDo: "Confira o método e o Transfer-Encoding que o cliente enviou.",
        },
        503: {
            whatHappened: "Nenhum backend estava de pé para receber a requisição: todos saíram do rodízio.",
            whatToDo: "Veja o estado deles na visão geral.",
        },
        505: {
            whatHappened: "A requisição usa uma versão do HTTP que o frevo não suporta.",
            whatToDo: "Configure o cliente para usar o HTTP/1.1.",
        },
    },
    causesByType: {
        [PROXY_ERROR.CONNECTION_REFUSED]: {
            whatHappened: "O backend recusou a conexão: nada estava ouvindo na porta dele.",
            whatToDo: "Confira se ele está rodando e se a porta é a do --target.",
        },
        [PROXY_ERROR.CONNECTION_TERMINATED]: {
            whatHappened: "O backend derrubou a conexão antes de responder.",
            whatToDo: "Costuma ser um crash no handler: veja o log do backend nesse horário.",
        },
        [PROXY_ERROR.CONNECTION_TIMEOUT]: {
            whatHappened: "O backend não aceitou a conexão no prazo.",
            whatToDo: "Confira se ele está travado, sobrecarregado ou atrás de um firewall que descarta os pacotes.",
        },
        [PROXY_ERROR.DESTINATION_NOT_FOUND]: {
            whatHappened: "Nenhuma rota do frevo atende esse caminho, e a requisição não chegou a nenhum backend.",
            whatToDo: 'Confira o caminho e o routes do frevo.config.ts. A rota "/" recebe o que as outras não atendem.',
        },
        [PROXY_ERROR.DESTINATION_UNAVAILABLE]: {
            whatHappened: "Nenhum backend estava de pé para receber a requisição.",
            whatToDo: "Veja o estado deles na visão geral.",
        },
        [PROXY_ERROR.DNS_ERROR]: {
            whatHappened: "O nome do backend não foi encontrado no DNS.",
            whatToDo: "Confira o host no --target.",
        },
        [PROXY_ERROR.HTTP_PROTOCOL_ERROR]: {
            whatHappened: "O backend respondeu algo que não é HTTP válido.",
            whatToDo: "Confira se a porta do --target é a do servidor HTTP, e não a de outro serviço.",
        },
        [PROXY_ERROR.HTTP_REQUEST_DENIED]: {
            whatHappened: "O cliente passou do limite do --rate-limit.",
            whatToDo: "Ele pode tentar de novo depois do tempo indicado no Retry-After.",
        },
        [PROXY_ERROR.HTTP_REQUEST_ERROR]: {
            whatHappened: "O frevo recusou a requisição antes de encaminhá-la.",
            whatToDo: "Confira o que o cliente enviou.",
        },
        [PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE]: {
            whatHappened: "Os cabeçalhos da resposta do backend passaram do limite de tamanho.",
            whatToDo: "Procure um cookie ou um cabeçalho gerado grande demais.",
        },
        // O proxy usa o mesmo tipo quando a conexão fecha antes da cabeça (502) e no meio do corpo (o status já enviado).
        [PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE]: {
            whatHappened: "A resposta do backend parou antes do fim: a conexão fechou antes de ela terminar de chegar.",
            whatToDo: "Costuma ser um crash no handler: veja o log do backend nesse horário.",
        },
        [PROXY_ERROR.HTTP_RESPONSE_TIMEOUT]: {
            whatHappened: "O backend não respondeu no prazo do --timeout. É um timeout do proxy.",
            whatToDo: "Veja se o seu código está lento ou travado nessa rota.",
        },
        [PROXY_ERROR.PROXY_INTERNAL_ERROR]: {
            whatHappened: "O sistema não deixou o frevo abrir mais uma conexão: as portas ou os arquivos disponíveis acabaram. O backend não tem culpa.",
            whatToDo: "Espere alguns minutos ou reduza o ritmo das requisições: costuma acontecer num teste de carga.",
        },
        [FREVO_ERROR.INTERNAL_ERROR]: {
            whatHappened: "Uma exceção no handler do frevo.",
            whatToDo: "O stack trace está no log do frevo, com o mesmo requestId.",
        },
    },
    causesByFault: {
        [SIMULATED_FAULT.ERROR]: {
            whatHappened: "O backend respondeu, e o frevo trocou a resposta dele por um 500.",
            whatToDo: "Veja se o cliente mostrou um erro claro. A requisição foi atendida: repetir um POST pode gravar duas vezes.",
        },
        [SIMULATED_FAULT.DROP]: {
            whatHappened: "O backend respondeu, e o frevo fingiu que a conexão com ele caiu antes disso.",
            whatToDo: "Veja como o cliente reagiu ao 502. A requisição foi atendida: repetir um POST pode gravar duas vezes.",
        },
        [SIMULATED_FAULT.CUT]: {
            whatHappened: "O frevo cortou o corpo da resposta no meio, depois de o status já ter saído.",
            whatToDo: "Veja se o cliente percebeu que a resposta veio incompleta, mesmo com um status de sucesso.",
        },
    },
};
