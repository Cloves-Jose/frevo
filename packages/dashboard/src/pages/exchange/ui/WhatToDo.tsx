import { useMessages } from "../../../shared/i18n";
import { EXCHANGE_MESSAGES } from "../i18n";

// O que fazer diante de uma falha ou de um bloqueio de CORS, com o rótulo em destaque.
export function WhatToDo({ children }: Readonly<{ children: string }>) {
    const { whatToDo } = useMessages(EXCHANGE_MESSAGES).whatHappened;
    return (
        <p>
            <strong className="font-semibold">{whatToDo}</strong> {children}
        </p>
    );
}
