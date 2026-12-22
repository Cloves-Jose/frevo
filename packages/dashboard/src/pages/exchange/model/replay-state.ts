// Os momentos de uma repetição: o pedido ao frevo e, aceito, a espera pela troca nova no stream, que só chega quando a
// cabeça da resposta fica pronta. Recusado, porque a troca não está mais guardada, ou sem resposta do frevo.
export const REPLAY_STATE = {
    IDLE: "idle",
    REQUESTING: "requesting",
    WAITING: "waiting",
    MISSING: "missing",
    FAILED: "failed",
} as const;

export type ReplayStateKind = (typeof REPLAY_STATE)[keyof typeof REPLAY_STATE];

export type ReplayState =
    | { kind: typeof REPLAY_STATE.IDLE | typeof REPLAY_STATE.REQUESTING | typeof REPLAY_STATE.MISSING | typeof REPLAY_STATE.FAILED }
    | { kind: typeof REPLAY_STATE.WAITING; exchangeId: string };

// Enquanto uma repetição está em andamento, não começa outra.
export function isReplaying({ kind }: ReplayState): boolean {
    return kind === REPLAY_STATE.REQUESTING || kind === REPLAY_STATE.WAITING;
}

// O id da troca nova, enquanto ela não chega; nenhuma troca tem o id vazio.
export function awaitedExchangeOf(state: ReplayState): string {
    return state.kind === REPLAY_STATE.WAITING ? state.exchangeId : "";
}
