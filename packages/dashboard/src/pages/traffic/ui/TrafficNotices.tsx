import { CONNECTION_STATUS, type ConnectionStatus } from "../../../entities/traffic";
import { joinClasses, pluralize } from "../../../shared/lib";

const NOTICE_CLASSES = "rounded-md px-3 py-2 text-body-sm";
const NEW_EXCHANGE_FORMS = { one: "troca nova chegou", other: "trocas novas chegaram" };

interface TrafficNoticesProps {
    connection: ConnectionStatus;
    paused: boolean;
    arrivedSincePause: number;
}

// Por que a lista não se mexe: a conexão caiu, ou a pessoa a pausou. Anunciados ao leitor de tela quando aparecem.
export function TrafficNotices({ connection, paused, arrivedSincePause }: Readonly<TrafficNoticesProps>) {
    return (
        <div role="status" className="flex flex-col gap-2 empty:hidden">
            {connection === CONNECTION_STATUS.RECONNECTING ? (
                <p className={joinClasses(NOTICE_CLASSES, "bg-warning-bg text-warning")}>
                    Reconectando ao frevo. A lista fica parada até a conexão voltar.
                </p>
            ) : null}
            {paused ? (
                <p className={joinClasses(NOTICE_CLASSES, "bg-surface-raised text-ink")}>
                    Lista pausada: {arrivedSincePause} {pluralize(arrivedSincePause, NEW_EXCHANGE_FORMS)} desde a pausa.
                </p>
            ) : null}
        </div>
    );
}
