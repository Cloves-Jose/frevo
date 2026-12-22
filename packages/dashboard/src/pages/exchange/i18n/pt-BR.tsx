import { ATTEMPT_RESPONDED, COMPLETION, PROXY_ERROR, SIMULATED_FAULT, TUNNEL_CLOSER } from "@frevo/events";

import { CORS_PROBLEM } from "../../../entities/traffic";
import { REPLAY_STATE } from "../model/replay-state";
import type { ExchangeMessages } from "./exchange-messages";

export const PT_BR: ExchangeMessages = {
    page: {
        breadcrumb: "Caminho até esta tela",
        liveTraffic: "Tráfego ao vivo",
        exchange: (id) => `Troca ${id}`,
        subtitle: "O detalhe de uma requisição que passou pelo frevo.",
        notRetained: (retained) =>
            `Esta troca não está mais guardada: o frevo mantém as últimas ${retained} e recomeça do zero quando reinicia.`,
        seeLiveTraffic: "Ver o tráfego ao vivo",
        lasted: (duration) => `durou ${duration}`,
        backend: "backend",
        replayOf: (id) => `Repetição da troca ${id}`,
    },
    replay: {
        button: "Repetir requisição",
        notes: {
            [REPLAY_STATE.IDLE]: "Envia de novo ao backend, com o mesmo corpo e os mesmos cabeçalhos.",
            [REPLAY_STATE.REQUESTING]: "Repetindo…",
            [REPLAY_STATE.WAITING]: "Repetindo…",
            [REPLAY_STATE.MISSING]: "Esta troca não está mais guardada no frevo: ele mantém as últimas 500.",
            [REPLAY_STATE.FAILED]: "O frevo não respondeu ao pedido.",
        },
        notKept: "O frevo não guarda um WebSocket nem um corpo acima de 64 KiB para repetir.",
    },
    curl: {
        button: "Copiar como curl",
        copied: "Copiado.",
        failed: "O navegador não deixou copiar.",
        bodyOmitted: (size) => `O corpo (${size}) não é gravado e ficou de fora.`,
        valuesMasked: "Os valores mascarados foram como <oculto>.",
        placeholder: "<oculto>",
    },
    whatHappened: {
        title: "O que aconteceu",
        whatToDo: "O que fazer:",
        learnMore: "Entenda este erro",
        learnStatus: (status) => `Entenda o ${status}`,
        searchLog: ({ time, requestId, route }) => (
            <>
                No log, procure por volta das {time}, pelo X-Request-Id {requestId} ou por {route}.
            </>
        ),
    },
    cors: {
        title: "Bloqueada pelo navegador (CORS)",
        blocked: (origin) => <>A página de {origin} não consegue ler esta resposta</>,
        note: "O frevo deduz o bloqueio pelos cabeçalhos. A regra só vale para navegadores: no curl, a mesma chamada funciona.",
        learnMore: "Entenda o CORS",
        problems: {
            [CORS_PROBLEM.HIDDEN_PROXY_ERROR]: () => ({
                whatHappened:
                    "O frevo gerou esta resposta, sem os cabeçalhos de CORS. O navegador mostra um erro de CORS, mas o problema é outro.",
                whatToDo: "Resolva o erro que o frevo respondeu, e não a configuração de CORS.",
            }),
            [CORS_PROBLEM.PREFLIGHT_REFUSED]: ({ detail }) => ({
                whatHappened: `Antes da requisição, o navegador pergunta com um OPTIONS (o preflight) se pode fazê-la. A resposta foi ${detail}, e a requisição nem chega a sair.`,
                whatToDo: "Faça o backend responder ao OPTIONS desta rota com um 204 e os cabeçalhos de CORS, antes da autenticação.",
            }),
            [CORS_PROBLEM.MISSING_ALLOW_ORIGIN]: ({ origin }) => ({
                whatHappened: "A resposta não diz que outras origens podem lê-la: falta o Access-Control-Allow-Origin.",
                whatToDo: `No backend, responda com Access-Control-Allow-Origin: ${origin}.`,
            }),
            [CORS_PROBLEM.OTHER_ORIGIN_ALLOWED]: ({ origin, detail }) => ({
                whatHappened: `A resposta libera ${detail}, e a página é de ${origin}. Os dois precisam ser idênticos, com o protocolo e a porta, e só um valor é aceito.`,
                whatToDo: `No backend, acrescente ${origin} às origens liberadas e devolva só a que fez a chamada.`,
            }),
            [CORS_PROBLEM.WILDCARD_WITH_CREDENTIALS]: ({ origin }) => ({
                whatHappened: "A requisição levou cookies, e nesse caso o navegador não aceita o Access-Control-Allow-Origin: *.",
                whatToDo: `No backend, troque o * por ${origin} e acrescente Access-Control-Allow-Credentials: true.`,
            }),
            [CORS_PROBLEM.MISSING_ALLOW_CREDENTIALS]: () => ({
                whatHappened: "A requisição levou cookies, e a resposta não diz que aceita credenciais.",
                whatToDo: "No backend, acrescente Access-Control-Allow-Credentials: true.",
            }),
            [CORS_PROBLEM.METHOD_NOT_ALLOWED]: ({ detail }) => ({
                whatHappened: `O preflight perguntou pelo método ${detail}, e a resposta não o libera.`,
                whatToDo: `No backend, inclua ${detail} no Access-Control-Allow-Methods.`,
            }),
            [CORS_PROBLEM.HEADER_NOT_ALLOWED]: ({ detail }) => ({
                whatHappened: `O preflight perguntou por cabeçalhos que a resposta não libera: ${detail}.`,
                whatToDo: `No backend, inclua ${detail} no Access-Control-Allow-Headers.`,
            }),
        },
    },
    attempts: {
        title: "Tentativas",
        connectedIn: (duration) => `conexão aberta em ${duration}`,
        reusedConnection: "conexão reaproveitada",
        note: "Quando a conexão nem abre, o frevo tira o backend do rodízio e tenta o próximo.",
        outcomes: {
            [ATTEMPT_RESPONDED]: "respondeu",
            [PROXY_ERROR.CONNECTION_REFUSED]: "recusou a conexão",
            [PROXY_ERROR.CONNECTION_TERMINATED]: "fechou a conexão sem responder",
            [PROXY_ERROR.CONNECTION_TIMEOUT]: "não aceitou a conexão no prazo",
            [PROXY_ERROR.DNS_ERROR]: "não foi encontrado no DNS",
            [PROXY_ERROR.HTTP_PROTOCOL_ERROR]: "respondeu algo que não é HTTP válido",
            [PROXY_ERROR.HTTP_RESPONSE_HEADER_SECTION_SIZE]: "respondeu com cabeçalhos grandes demais",
            [PROXY_ERROR.HTTP_RESPONSE_INCOMPLETE]: "fechou a conexão no meio da resposta",
            [PROXY_ERROR.HTTP_RESPONSE_TIMEOUT]: "não respondeu no prazo",
            [PROXY_ERROR.PROXY_INTERNAL_ERROR]: "não foi procurado: faltou ao frevo uma porta ou um arquivo do sistema",
        },
    },
    timeline: {
        title: "Linha do tempo",
        total: (duration) => `${duration} no total`,
        failedHere: "(a falha foi aqui)",
        replacedConnection:
            "O backend fechou uma conexão reaproveitada antes de responder, e o frevo repetiu a requisição por uma nova. No log do backend, ela pode aparecer duas vezes.",
        steps: {
            arrival: "Requisição lida do cliente",
            simulatedLatency: "Latência simulada (chaos)",
            requestWait: "Espera pela requisição",
            attempts: (count) => `${count} tentativas nos backends`,
            frevoDecision: "Decisão do frevo",
            frevoAnswer: "Resposta preparada pelo frevo",
            connection: "Conexão com o backend",
            reusedConnection: "Conexão reaproveitada",
            sending: "Envio ao backend",
            responseWait: "Espera pela resposta",
            tunnel: "Túnel aberto",
            delivery: (status) => `${status} enviado ao cliente`,
        },
        notes: {
            closedByBackend: (timeout) =>
                `A espera terminou porque o backend fechou a conexão, e não por timeout: o prazo de resposta é de ${timeout}.`,
            refused: "O backend recusou a conexão: não foi um timeout.",
            connectTimeout: (timeout) => `O frevo desistiu no prazo de conexão, de ${timeout}.`,
            responseTimeout: (timeout) => `O frevo desistiu no prazo de resposta, de ${timeout}. O --timeout muda esse prazo.`,
            bodyCut: "O backend fechou a conexão no meio do corpo: não foi um timeout.",
            simulated: "A falha foi simulada depois de o backend responder: os tempos dele são os verdadeiros.",
        },
    },
    statusNotes: { proxy: "gerado pelo proxy", connection: "recusado pelo frevo" },
    completions: {
        [COMPLETION.COMPLETE]: "inteira",
        [COMPLETION.INTERRUPTED]: "interrompida",
        [COMPLETION.ABANDONED]: "abandonada pelo cliente",
    },
    summary: {
        title: "Resumo",
        time: "Hora",
        duration: "Duração",
        kind: "Tipo",
        backend: "Backend",
        client: "Cliente",
        simulatedLatency: "Latência simulada",
        simulatedFault: "Falha simulada",
        sentBody: "Corpo enviado",
        receivedBytes: "Bytes recebidos",
        fromBackend: "Do backend",
        toClient: "Ao cliente",
        clientToBackend: "Cliente → backend",
        backendToClient: "Backend → cliente",
        closedBy: "Fechado por",
        response: "Resposta",
        closers: { [TUNNEL_CLOSER.CLIENT]: "cliente", [TUNNEL_CLOSER.BACKEND]: "backend" },
        faults: {
            [SIMULATED_FAULT.ERROR]: "500 no lugar da resposta",
            [SIMULATED_FAULT.DROP]: "conexão derrubada",
            [SIMULATED_FAULT.CUT]: "corpo cortado no meio",
        },
    },
    headers: {
        title: "Cabeçalhos da requisição",
        comparedTitle: "Cabeçalhos da requisição: o que mudou no caminho",
        caption: "Os cabeçalhos que o cliente enviou",
        comparedCaption: "Cada cabeçalho nos dois saltos",
        maskedNote: "Cabeçalhos sensíveis ficam mascarados",
        rewritten: "O backend recebeu o caminho reescrito:",
        columns: {
            header: "Cabeçalho",
            toFrevo: "Do cliente para o frevo",
            toBackend: "Do frevo para o backend",
            why: "Por quê",
        },
        changes: { same: "Igual", changed: "Alterado", added: "Adicionado", removed: "Removido" },
        removed: "removido",
        reasons: {
            "own-connection": "cada salto tem a própria conexão",
            calculated: "calculado pelo frevo",
            "body-already-read": "o frevo já leu o corpo inteiro",
            "client-value-discarded": "o valor do cliente é descartado",
            required: "obrigatório no HTTP/1.1",
            "client-address": "endereço do cliente",
            "client-address-appended": "endereço do cliente no fim da lista",
            "requested-host": "host pedido",
            "stripped-prefix": "prefixo tirado do caminho",
            "original-protocol": "protocolo original",
            "log-correlation": "correlação nos logs",
            "unacceptable-id": "o do cliente não era um id aceitável",
            "hop-by-hop": "campo de salto",
        },
        readTheRule: "por quê",
        reveal: "Revelar",
        hide: "Ocultar",
    },
    received: {
        title: "O que chegou do cliente",
        total: (size) => `${size} no total`,
        noLine: "(nenhuma linha)",
        note: "Numa requisição recusada, o frevo guarda só a primeira linha, e não os cabeçalhos.",
    },
    responses: {
        backendTitle: "Resposta do backend",
        noneTitle: "Nenhuma resposta válida recebida",
        noneNote: "Se o backend tivesse respondido, a linha de status e os cabeçalhos dele apareceriam aqui.",
        clientTitle: "Resposta enviada ao cliente",
        tunnelBody: "Depois do 101, a conexão virou um túnel: as mensagens não são exibidas.",
        noBody: "Esta resposta não tem corpo.",
        sendingBody: "O corpo ainda está sendo enviado.",
        body: (size) => `Corpo de ${size}.`,
        bodiesNotShown: "Os corpos não são exibidos nesta versão do painel.",
    },
};
