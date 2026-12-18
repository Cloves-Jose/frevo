import type { Locale } from "@frevo/events";
import fs from "node:fs";
import { realpath, stat } from "node:fs/promises";
import path from "node:path";
import { HEADER, LF } from "../http/constants.js";
import { HTTP_MESSAGES } from "../http/messages.js";
import type { HttpResponse } from "../http/response.js";
import type { RouteHandler } from "../http/routing.js";
import { STATUS_CODE } from "../http/status.js";
import { EMPTY_SEGMENT, splitPathSegments } from "../http/target.js";
import { fail, succeed, type Result } from "../shared/result.js";
import { findContentType } from "./mime-types.js";

const NUL_CHARACTER = "\0";
const PARENT_DIRECTORY = "..";
const FIRST_RELATIVE_PART = 0;
const LAST_BYTE_OFFSET = 1;
const MISSING_PATH_ERRORS: ReadonlySet<string> = new Set(["ENOENT", "ENOTDIR"]);
const NO_SNIFF = "nosniff";

const PATH_REFUSAL = {
    UNSERVABLE_SEGMENT: "unservable-segment",
    MISSING: "missing",
    OUTSIDE_ROOT: "outside-root",
} as const;

type PathRefusal = (typeof PATH_REFUSAL)[keyof typeof PATH_REFUSAL];

export interface StaticFilesOptions {
    rootDirectory: string;
    mountPath: string;
    locale: Locale;
}

export function serveStaticFiles({ rootDirectory, mountPath, locale }: StaticFilesOptions): RouteHandler {
    const mountDepth = splitPathSegments(mountPath).length;
    return async (request) => (await findFileInside(rootDirectory, request.pathSegments.slice(mountDepth))) ?? buildFileNotFound(locale);
}

// Qualquer recusa vira o mesmo 404: dizer "existe, mas fora da pasta" ajudaria quem procura por brechas.
export function buildFileNotFound(locale: Locale): HttpResponse {
    return { status: STATUS_CODE.NOT_FOUND, body: HTTP_MESSAGES.fileNotFound[locale] + LF };
}

// O arquivo apontado pelos segmentos, relativos à pasta raiz; ausente se ele não existir ou estiver fora dela.
export async function findFileInside(rootDirectory: string, segments: readonly string[]): Promise<HttpResponse | undefined> {
    const filePath = await resolveInsideRoot(rootDirectory, segments);
    if (!filePath.ok) {
        return undefined;
    }

    const fileStats = await stat(filePath.value);
    return fileStats.isFile() ? buildFileResponse(filePath.value, fileStats.size) : undefined;
}

// Path traversal: segmentos como ".." ou "a\b" podem apontar para fora da pasta pública. Em vez de prever
// cada truque, resolve-se o caminho real (seguindo atalhos e links) e confere-se que ele continua dentro dela.
async function resolveInsideRoot(rootDirectory: string, segments: readonly string[]): Promise<Result<string, PathRefusal>> {
    if (segments.some(isUnservableSegment)) {
        return fail(PATH_REFUSAL.UNSERVABLE_SEGMENT);
    }

    // A pasta raiz pode não existir, como o build do painel antes do npm run build: nada dentro dela existe.
    const realRoot = await realpathIfExists(rootDirectory);
    if (realRoot === undefined) {
        return fail(PATH_REFUSAL.MISSING);
    }
    return resolveInsideRealRoot(realRoot, segments);
}

async function resolveInsideRealRoot(realRoot: string, segments: readonly string[]): Promise<Result<string, PathRefusal>> {
    const realFile = await realpathIfExists(path.resolve(realRoot, ...segments));
    if (realFile === undefined) {
        return fail(PATH_REFUSAL.MISSING);
    }
    if (!isInside(realRoot, realFile)) {
        return fail(PATH_REFUSAL.OUTSIDE_ROOT);
    }

    return succeed(realFile);
}

// Um segmento vazio ("a//b" ou barra no fim) seria descartado pelo path.resolve, e o arquivo responderia por um
// caminho que não é o dele; um NUL faria o sistema de arquivos lançar erro em vez de responder 404.
function isUnservableSegment(segment: string): boolean {
    return segment === EMPTY_SEGMENT || segment.includes(NUL_CHARACTER);
}

async function realpathIfExists(candidate: string): Promise<string | undefined> {
    try {
        return await realpath(candidate);
    } catch (error) {
        return absentIfMissing(error);
    }
}

// Caminho inexistente é ausência, não falha; permissão negada ou disco com defeito continuam subindo.
function absentIfMissing(error: unknown): undefined {
    if (isMissingPathError(error)) {
        return undefined;
    }
    throw error;
}

function isMissingPathError(error: unknown): boolean {
    return error instanceof Error && "code" in error && MISSING_PATH_ERRORS.has(String(error.code));
}

// path.relative começa com ".." quando o alvo está fora da raiz, e é absoluto quando está em outro disco.
function isInside(root: string, target: string): boolean {
    const relative = path.relative(root, target);
    return !path.isAbsolute(relative) && relative.split(path.sep)[FIRST_RELATIVE_PART] !== PARENT_DIRECTORY;
}

function buildFileResponse(filePath: string, size: number): HttpResponse {
    return {
        status: STATUS_CODE.OK,
        headers: new Map([
            [HEADER.CONTENT_TYPE, findContentType(filePath)],
            // Impede o navegador de "adivinhar" outro tipo pelo conteúdo, como executar um .txt como script.
            [HEADER.X_CONTENT_TYPE_OPTIONS, NO_SNIFF],
        ]),
        // "end" limita a leitura ao tamanho medido, para não enviar mais bytes que o Content-Length anunciou.
        body: { length: size, open: () => fs.createReadStream(filePath, { end: size - LAST_BYTE_OFFSET }) },
    };
}
