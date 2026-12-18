import type { RecordedRequest } from "@frevo/events";
import { Copy } from "lucide-react";
import { useState } from "react";

import { useLocale, useMessages } from "../../../shared/i18n";
import { formatBytes } from "../../../shared/lib";
import { EXCHANGE_MESSAGES } from "../i18n";
import { buildCurlCommand } from "../lib/curl-command";
import type { HeaderVisibility } from "../model/use-revealed-headers";

interface CopyAsCurlProps {
    request: RecordedRequest;
    visibility: HeaderVisibility;
}

const NOTHING_COPIED = "";
const BUTTON_CLASSES =
    "inline-flex cursor-pointer items-center gap-2 rounded-md border border-border-strong bg-surface px-3 py-2 text-body-sm font-medium text-ink hover:bg-surface-raised";

// O comando sai com o que está na tela: um valor mascarado vai mascarado, e o aviso diz o que falta para ele repetir a
// requisição original. O canto direito fica livre para o idioma e a troca de tema.
export function CopyAsCurl({ request, visibility }: Readonly<CopyAsCurlProps>) {
    const messages = useMessages(EXCHANGE_MESSAGES).curl;
    const copiedNote = useCopiedNote({ request, visibility });
    const [feedback, setFeedback] = useState(NOTHING_COPIED);
    const copy = async () => {
        const command = buildCurlCommand(request, { isHidden: visibility.isHidden, placeholder: messages.placeholder });
        setFeedback((await copyToClipboard(command)) ? copiedNote : messages.failed);
    };
    return (
        <div className="mr-22 flex max-w-72 shrink-0 flex-col items-end gap-1">
            <button type="button" onClick={copy} className={BUTTON_CLASSES}>
                <Copy aria-hidden="true" className="size-4" />
                {messages.button}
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

// O aviso de que copiou, com o que falta no comando para ele repetir a requisição original.
function useCopiedNote({ request, visibility }: CopyAsCurlProps): string {
    const { copied, bodyOmitted, valuesMasked } = useMessages(EXCHANGE_MESSAGES).curl;
    const size = formatBytes(request.bodyBytes, useLocale());
    const warnings = [
        request.bodyBytes > 0 && bodyOmitted(size),
        request.headers.some(([name]) => visibility.isHidden(name)) && valuesMasked,
    ];
    return [copied, ...warnings.filter((warning) => warning !== false)].join(" ");
}
