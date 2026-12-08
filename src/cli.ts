import { parseArgs } from "node:util";
import { parseBackendAddress, type BackendAddress } from "./proxy/backend-address.js";
import { fail, succeed, type Result } from "./shared/result.js";

const TARGET_OPTION = "target";
// No modo estrito, o parseArgs lança uma exceção em inglês, com stack trace, para qualquer argumento fora do
// esperado. Sem ele, opções desconhecidas e argumentos soltos chegam como tokens e são recusados com uma mensagem de uso.
const PARSE_CONFIG = {
    options: { [TARGET_OPTION]: { type: "string" } },
    strict: false,
    allowPositionals: true,
    tokens: true,
} as const;
const OPTION_TOKEN_KIND = "option";
const USAGE = `Uso: frevo [--${TARGET_OPTION} <endereço do backend>], por exemplo: frevo --${TARGET_OPTION} localhost:3000`;
const MISSING_TARGET_ADDRESS = `Falta o endereço do backend depois de --${TARGET_OPTION}. ${USAGE}`;

// Sem backend, o frevo atende as rotas da própria aplicação.
export interface CommandLine {
    backend?: BackendAddress;
}

type ParsedArguments = ReturnType<typeof parseArgs<typeof PARSE_CONFIG>>;
type ArgumentToken = ParsedArguments["tokens"][number];
type OptionToken = Extract<ArgumentToken, { kind: typeof OPTION_TOKEN_KIND }>;
type TargetValue = ParsedArguments["values"][typeof TARGET_OPTION];

// Um erro de digitação na linha de comando é esperado, não uma falha do programa: vira uma mensagem de uso.
export function parseCommandLine(args: string[]): Result<CommandLine, string> {
    const { values, positionals, tokens } = readArguments(args);
    const unknownOption = tokens.find(isUnknownOption);
    if (unknownOption !== undefined) {
        return fail(`Opção desconhecida: "${unknownOption.rawName}". ${USAGE}`);
    }
    const [unexpectedArgument] = positionals;
    if (unexpectedArgument !== undefined) {
        return fail(`Argumento inesperado: "${unexpectedArgument}". Para encaminhar a um backend, use --${TARGET_OPTION} ${unexpectedArgument}`);
    }

    return parseTargetOption(values[TARGET_OPTION]);
}

function readArguments(args: string[]): ParsedArguments {
    return parseArgs({ ...PARSE_CONFIG, args });
}

function isUnknownOption(token: ArgumentToken): token is OptionToken {
    return token.kind === OPTION_TOKEN_KIND && token.name !== TARGET_OPTION;
}

// Fora do modo estrito, um --target sem valor chega como true, e não como texto.
function parseTargetOption(target: TargetValue): Result<CommandLine, string> {
    if (target === undefined) {
        return succeed({});
    }
    if (typeof target === "boolean") {
        return fail(MISSING_TARGET_ADDRESS);
    }

    const backend = parseBackendAddress(target);
    return backend.ok ? succeed({ backend: backend.value }) : backend;
}
