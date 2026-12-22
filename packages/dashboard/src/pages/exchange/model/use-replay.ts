import { useEffect, useState } from "react";
import { useNavigate } from "react-router";

import { selectExchangeById, useReplayExchange, useTrafficSelector } from "../../../entities/traffic";
import { REPLAY_OUTCOME, type ReplayOutcome } from "../../../shared/api";
import { exchangePathOf } from "../../../shared/config";
import { awaitedExchangeOf, REPLAY_STATE, type ReplayState } from "./replay-state";

export interface Replay {
    state: ReplayState;
    replay: () => void;
}

// Pede a repetição e, quando a troca nova chega pelo stream, abre o detalhe dela. Abrir antes mostraria "esta troca não
// está mais guardada" enquanto o backend responde.
export function useReplay(exchangeId: string): Replay {
    const replayExchange = useReplayExchange();
    const [state, setState] = useState<ReplayState>({ kind: REPLAY_STATE.IDLE });
    useOpenWhenArrived(awaitedExchangeOf(state));
    const replay = () => {
        setState({ kind: REPLAY_STATE.REQUESTING });
        replayExchange(exchangeId).then(
            (outcome) => setState(stateAfter(outcome)),
            () => setState({ kind: REPLAY_STATE.FAILED }),
        );
    };
    return { state, replay };
}

function stateAfter(outcome: ReplayOutcome): ReplayState {
    return outcome.kind === REPLAY_OUTCOME.STARTED ? { kind: REPLAY_STATE.WAITING, exchangeId: outcome.id } : { kind: REPLAY_STATE.MISSING };
}

function useOpenWhenArrived(awaitedId: string): void {
    const navigate = useNavigate();
    const arrived = useTrafficSelector(selectExchangeById(awaitedId)) !== undefined;
    useEffect(() => {
        if (arrived) {
            void navigate(exchangePathOf(awaitedId));
        }
    }, [arrived, awaitedId, navigate]);
}
