import type { RecordedRequest } from "@frevo/events";
import { RotateCcw } from "lucide-react";

import { useMessages } from "../../../shared/i18n";
import { EXCHANGE_MESSAGES } from "../i18n";
import { isReplaying } from "../model/replay-state";
import { useReplay } from "../model/use-replay";
import { ActionButton } from "./ActionButton";

interface ReplayRequestProps {
    exchangeId: string;
    request: RecordedRequest;
}

// O frevo envia a requisição de novo, pelo mesmo caminho (o limite e o chaos valem para ela), e a repetição é uma
// troca nova, que o painel abre quando chega.
export function ReplayRequest({ exchangeId, request }: Readonly<ReplayRequestProps>) {
    const messages = useMessages(EXCHANGE_MESSAGES).replay;
    const { state, replay } = useReplay(exchangeId);
    const note = request.replayable ? messages.notes[state.kind] : messages.notKept;
    return <ActionButton icon={RotateCcw} label={messages.button} note={note} onClick={replay} disabled={!request.replayable || isReplaying(state)} />;
}
