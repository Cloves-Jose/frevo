import { CORS_PROBLEM, type CorsBlock, type CorsProblem } from "../../../entities/traffic";

export interface CorsExplanation {
    whatHappened: string;
    whatToDo: string;
}

export const CORS_REFERENCE_URL = "https://developer.mozilla.org/pt-BR/docs/Web/HTTP/Guides/CORS";

const EXPLANATIONS: Readonly<Record<CorsProblem, (block: CorsBlock) => CorsExplanation>> = {
    [CORS_PROBLEM.HIDDEN_PROXY_ERROR]: () => ({
        whatHappened: "O frevo gerou esta resposta, sem os cabeçalhos de CORS. O navegador mostra um erro de CORS, mas o problema é outro.",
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
};

export function explainCorsBlock(block: CorsBlock): CorsExplanation {
    return EXPLANATIONS[block.problem](block);
}
