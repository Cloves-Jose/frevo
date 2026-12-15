import type { ExchangeEvent } from "@frevo/events";
import { useMemo, useState } from "react";

import { selectExchangeById, useTrafficSelector } from "../../../entities/traffic";

// A troca no estado mais novo, guardada enquanto a tela estiver aberta: com muito tráfego, ela sai das últimas que o
// servidor mantém em menos de um minuto, e quem a está lendo não pode perdê-la.
export function useExchange(id: string): ExchangeEvent | undefined {
    const select = useMemo(() => selectExchangeById(id), [id]);
    const newest = useTrafficSelector(select);
    const [kept, setKept] = useState(newest);
    if (newest !== undefined && newest !== kept && isSameExchange(newest, kept)) setKept(newest);
    return kept;
}

// Os ids recomeçam quando o frevo reinicia: outra troca com o mesmo id não toma o lugar da que está na tela.
function isSameExchange(newest: ExchangeEvent, kept: ExchangeEvent | undefined): boolean {
    return kept === undefined || newest.requestId === kept.requestId;
}
