import type { RecordedRequest } from "@frevo/events";
import { Copy } from "lucide-react";
import { useState } from "react";

import { formatBytes } from "../../../shared/lib";
import { buildCurlCommand } from "../lib/curl-command";
import type { HeaderVisibility } from "../model/use-revealed-headers";

interface CopyAsCurlProps {
    request: RecordedRequest;
    visibility: HeaderVisibility;
}

const NOTHING_COPIED = "";
const COPY_FAILED = "O navegador não deixou copiar.";
const BUTTON_CLASSES =
    "inline-flex cursor-pointer items-center gap-2 rounded-md border border-border-strong bg-surface px-3 py-2 text-body-sm font-medium text-ink hover:bg-surface-raised";

// O comando sai com o que está na tela: um valor mascarado vai mascarado, e o aviso diz o que falta para ele repetir a
// requisição original. O canto direito fica livre para a troca de tema.
export function CopyAsCurl({ request, visibility }: Readonly<CopyAsCurlProps>) {
    const [feedback, setFeedback] = useState(NOTHING_COPIED);
    const copy = async () => {
        const copied = await copyToClipboard(buildCurlCommand(request, visibility.isHidden));
        setFeedback(copied ? describeCopy(request, visibility) : COPY_FAILED);
    };
    return (
        <div className="mr-12 flex max-w-72 shrink-0 flex-col items-end gap-1">
            <button type="button" onClick={copy} className={BUTTON_CLASSES}>
                <Copy aria-hidden="true" className="size-4" />
                Copiar como curl
            </button>
            <p role="status" className="text-right text-body-sm text-ink-muted">
                {feedback}
            </p>
        </div>
    );
}

// Falha com a permissão negada, ou fora de um contexto seguro, onde a área de transferência nem existe.
async function copyToClipboard(text: string): Promise<boolean> {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {
        return false;
    }
}

function describeCopy({ headers, bodyBytes }: RecordedRequest, { isHidden }: HeaderVisibility): string {
    const warnings = [
        bodyBytes > 0 && `O corpo (${formatBytes(bodyBytes)}) não é gravado e ficou de fora.`,
        headers.some(([name]) => isHidden(name)) && "Os valores mascarados foram como <oculto>.",
    ];
    return ["Copiado.", ...warnings.filter((warning) => warning !== false)].join(" ");
}
