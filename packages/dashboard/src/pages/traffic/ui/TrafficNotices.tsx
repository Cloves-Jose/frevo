import { CONNECTION_STATUS, type ConnectionStatus } from "../../../entities/traffic";
import { useMessages } from "../../../shared/i18n";
import { joinClasses } from "../../../shared/lib";
import { TRAFFIC_PAGE_MESSAGES } from "../i18n";

const NOTICE_CLASSES = "rounded-md px-3 py-2 text-body-sm";

interface TrafficNoticesProps {
    connection: ConnectionStatus;
    paused: boolean;
    arrivedSincePause: number;
}

// Por que a lista não se mexe: a conexão caiu, ou a pessoa a pausou. Anunciados ao leitor de tela quando aparecem.
export function TrafficNotices({ connection, paused, arrivedSincePause }: Readonly<TrafficNoticesProps>) {
    const { notices } = useMessages(TRAFFIC_PAGE_MESSAGES);
    return (
        <div role="status" className="flex flex-col gap-2 empty:hidden">
            {connection === CONNECTION_STATUS.RECONNECTING ? (
                <p className={joinClasses(NOTICE_CLASSES, "bg-warning-bg text-warning")}>{notices.reconnecting}</p>
            ) : null}
            {paused ? (
                <p className={joinClasses(NOTICE_CLASSES, "bg-surface-raised text-ink")}>{notices.paused(arrivedSincePause)}</p>
            ) : null}
        </div>
    );
}
