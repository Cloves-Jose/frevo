import type { RecordedRequest } from "@frevo/events";
import { Copy } from "lucide-react";
import { useState } from "react";

import { useLocale, useMessages } from "../../../shared/i18n";
import { formatBytes } from "../../../shared/lib";
import { EXCHANGE_MESSAGES } from "../i18n";
import { buildCurlCommand } from "../lib/curl-command";
import type { HeaderVisibility } from "../model/use-revealed-headers";
import { ActionButton } from "./ActionButton";

interface CopyAsCurlProps {
    request: RecordedRequest;
    visibility: HeaderVisibility;
}

const NOTHING_COPIED = "";

// O comando sai com o que está na tela: um valor mascarado vai mascarado, e o aviso diz o que falta para ele repetir a
// requisição original.
export function CopyAsCurl({ request, visibility }: Readonly<CopyAsCurlProps>) {
    const messages = useMessages(EXCHANGE_MESSAGES).curl;
    const copiedNote = useCopiedNote({ request, visibility });
    const [feedback, setFeedback] = useState(NOTHING_COPIED);
    const copy = async () => {
        const command = buildCurlCommand(request, { isHidden: visibility.isHidden, placeholder: messages.placeholder });
        setFeedback((await copyToClipboard(command)) ? copiedNote : messages.failed);
    };
    return <ActionButton icon={Copy} label={messages.button} note={feedback} onClick={copy} />;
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
