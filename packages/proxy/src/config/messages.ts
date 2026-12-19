import type { LocalizedText } from "../shared/localized-text.js";

const ROUTE_EXAMPLE = '{ targets: ["localhost:3000"] }';

// O que está errado nas opções, venham da linha de comando ou do frevo.config.ts, e como corrigir.
export const CONFIG_MESSAGES = {
    bothBackendOptions: {
        "pt-BR": 'Use targets ou routes, e não os dois: a rota "/" faz o papel do targets',
        en: 'Use targets or routes, not both: the "/" route does the job of targets',
        es: 'Usa targets o routes, pero no ambos: la ruta "/" cumple la función de targets',
    },
    optionWithoutTarget: (option: string): LocalizedText => ({
        "pt-BR": `O ${option} só vale para um backend: informe também o --target, ou targets ou routes no frevo.config.ts`,
        en: `${option} only applies to a backend: also give --target, or targets or routes in frevo.config.ts`,
        es: `${option} solo vale para un backend: indica también --target, o targets o routes en frevo.config.ts`,
    }),
    samePort: (port: number): LocalizedText => ({
        "pt-BR": `O frevo e o painel não cabem na mesma porta, a ${port}. Escolha outra com --port ou --dashboard-port`,
        en: `frevo and the dashboard cannot share the same port, ${port}. Choose another with --port or --dashboard-port`,
        es: `frevo y el panel no caben en el mismo puerto, el ${port}. Elige otro con --port o --dashboard-port`,
    }),
    bodyLimitTooLarge: (text: string): LocalizedText => ({
        "pt-BR": `Tamanho grande demais: "${text}". O máximo é 50mb, porque o corpo fica na memória até ser encaminhado`,
        en: `Size too large: "${text}". The maximum is 50mb, because the body stays in memory until it is forwarded`,
        es: `Tamaño demasiado grande: "${text}". El máximo es 50mb, porque el cuerpo queda en memoria hasta reenviarse`,
    }),
    fileNotFound: (filePath: string): LocalizedText => ({
        "pt-BR": `Arquivo de configuração não encontrado: "${filePath}"`,
        en: `Configuration file not found: "${filePath}"`,
        es: `Archivo de configuración no encontrado: "${filePath}"`,
    }),
    profileWithoutFile: (profile: string): LocalizedText => ({
        "pt-BR": `O perfil "${profile}" precisa de um frevo.config.ts na pasta atual, ou do --config com o caminho dele`,
        en: `The profile "${profile}" needs a frevo.config.ts in the current folder, or --config with its path`,
        es: `El perfil "${profile}" necesita un frevo.config.ts en la carpeta actual, o --config con su ruta`,
    }),
    missingDefaultExport: {
        "pt-BR": "precisa de um export default com as opções",
        en: "needs an export default with the options",
        es: "necesita un export default con las opciones",
    },
    unreadableFile: (cause: string, hint: LocalizedText): LocalizedText => ({
        "pt-BR": `não foi possível ler o arquivo (${cause})${hint["pt-BR"]}`,
        en: `could not read the file (${cause})${hint.en}`,
        es: `no se pudo leer el archivo (${cause})${hint.es}`,
    }),
    commonJsHint: {
        "pt-BR": '. Se o package.json do projeto tem "type": "commonjs", renomeie o arquivo para frevo.config.mts',
        en: '. If the project\'s package.json has "type": "commonjs", rename the file to frevo.config.mts',
        es: '. Si el package.json del proyecto tiene "type": "commonjs", cambia el nombre del archivo a frevo.config.mts',
    },
    oldNodeHint: {
        "pt-BR": ". Para ler um arquivo TypeScript, o frevo precisa do Node 22.18 ou mais novo",
        en: ". To read a TypeScript file, frevo needs Node 22.18 or newer",
        es: ". Para leer un archivo TypeScript, frevo necesita Node 22.18 o más reciente",
    },
    noHint: { "pt-BR": "", en: "", es: "" },
    exportIsNotObject: {
        "pt-BR": "O export default precisa ser um objeto com as opções",
        en: "The export default must be an object with the options",
        es: "El export default debe ser un objeto con las opciones",
    },
    profilesAreNotObject: {
        "pt-BR": "precisa ser um objeto, com um perfil em cada nome",
        en: "must be an object, with one profile per name",
        es: "debe ser un objeto, con un perfil en cada nombre",
    },
    profileIsNotObject: {
        "pt-BR": "precisa ser um objeto com as opções",
        en: "must be an object with the options",
        es: "debe ser un objeto con las opciones",
    },
    inProfile: (name: string, error: LocalizedText): LocalizedText => ({
        "pt-BR": `perfil "${name}": ${error["pt-BR"]}`,
        en: `profile "${name}": ${error.en}`,
        es: `perfil "${name}": ${error.es}`,
    }),
    noProfiles: (profile: string): LocalizedText => ({
        "pt-BR": `Perfil desconhecido: "${profile}". O arquivo não declara nenhum, em profiles`,
        en: `Unknown profile: "${profile}". The file declares none, in profiles`,
        es: `Perfil desconocido: "${profile}". El archivo no declara ninguno, en profiles`,
    }),
    unknownProfile: (profile: string, names: string): LocalizedText => ({
        "pt-BR": `Perfil desconhecido: "${profile}". Os declarados são: ${names}`,
        en: `Unknown profile: "${profile}". The declared ones are: ${names}`,
        es: `Perfil desconocido: "${profile}". Los declarados son: ${names}`,
    }),
    unknownOption: (name: string, known: string): LocalizedText => ({
        "pt-BR": `Opção desconhecida: "${name}". As opções são: ${known}`,
        en: `Unknown option: "${name}". The options are: ${known}`,
        es: `Opción desconocida: "${name}". Las opciones son: ${known}`,
    }),
    notText: {
        "pt-BR": "precisa ser um texto ou um número",
        en: "must be a string or a number",
        es: "debe ser un texto o un número",
    },
    notFlag: {
        "pt-BR": "precisa ser true ou false",
        en: "must be true or false",
        es: "debe ser true o false",
    },
    notList: {
        "pt-BR": 'precisa ser uma lista, como ["localhost:3000"]',
        en: 'must be a list, such as ["localhost:3000"]',
        es: 'debe ser una lista, como ["localhost:3000"]',
    },
    routesAreNotObject: {
        "pt-BR": `precisa ser um objeto, com uma rota em cada prefixo, como { "/api": ${ROUTE_EXAMPLE} }`,
        en: `must be an object, with one route per prefix, such as { "/api": ${ROUTE_EXAMPLE} }`,
        es: `debe ser un objeto, con una ruta en cada prefijo, como { "/api": ${ROUTE_EXAMPLE} }`,
    },
    routeIsNotObject: {
        "pt-BR": `precisa ser um objeto, como ${ROUTE_EXAMPLE}`,
        en: `must be an object, such as ${ROUTE_EXAMPLE}`,
        es: `debe ser un objeto, como ${ROUTE_EXAMPLE}`,
    },
    inRoute: (prefix: string, error: LocalizedText): LocalizedText => ({
        "pt-BR": `rota "${prefix}": ${error["pt-BR"]}`,
        en: `route "${prefix}": ${error.en}`,
        es: `ruta "${prefix}": ${error.es}`,
    }),
    repeatedRoute: (prefix: string): LocalizedText => ({
        "pt-BR": `A rota "${prefix}" aparece mais de uma vez`,
        en: `The route "${prefix}" appears more than once`,
        es: `La ruta "${prefix}" aparece más de una vez`,
    }),
    noBackends: {
        "pt-BR": "Informe pelo menos um backend, como localhost:3000",
        en: "Give at least one backend, such as localhost:3000",
        es: "Indica al menos un backend, como localhost:3000",
    },
    noRoutes: {
        "pt-BR": `Informe pelo menos uma rota, como { "/api": ${ROUTE_EXAMPLE} }`,
        en: `Give at least one route, such as { "/api": ${ROUTE_EXAMPLE} }`,
        es: `Indica al menos una ruta, como { "/api": ${ROUTE_EXAMPLE} }`,
    },
};
