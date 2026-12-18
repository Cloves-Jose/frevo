import { useMessages } from "../../../shared/i18n";
import { EXCHANGE_MESSAGES } from "../i18n";
import { isSensitiveHeader, maskValue } from "../lib/sensitive-headers";
import type { HeaderVisibility } from "../model/use-revealed-headers";

interface HeaderValueProps {
    name: string;
    value: string;
    visibility: HeaderVisibility;
}

// O valor de um cabeçalho, mascarado se ele for sensível e ninguém pediu para ver.
export function HeaderValue({ name, value, visibility }: Readonly<HeaderValueProps>) {
    return <span className="break-all">{visibility.isHidden(name) ? maskValue(value) : value}</span>;
}

// Um botão por cabeçalho sensível: revela (ou volta a ocultar) o valor em todos os lugares da tela.
export function RevealButton({ name, visibility }: Readonly<Omit<HeaderValueProps, "value">>) {
    const { hide, reveal } = useMessages(EXCHANGE_MESSAGES).headers;
    if (!isSensitiveHeader(name)) return null;
    const action = visibility.isHidden(name) ? reveal : hide;
    return (
        <button
            type="button"
            onClick={() => visibility.toggle(name)}
            aria-label={`${action} ${name}`}
            className="ml-2 cursor-pointer font-sans text-label text-accent-ink underline"
        >
            {action}
        </button>
    );
}
