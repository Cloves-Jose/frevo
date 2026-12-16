import type { BackendStatus } from "@frevo/events";

import { selectBackends, useTrafficSelector } from "../../../entities/traffic";
import { formatClockTime, joinClasses } from "../../../shared/lib";
import { BACKEND_STATE_BADGES } from "../config/backend-states";
import { EmptyNote } from "../../../shared/ui/empty-note";
import { Panel } from "../../../shared/ui/panel";

// Cabem três backends; a partir do quarto, a lista rola por dentro, e o painel não muda de tamanho.
const CONTENT_HEIGHT_CLASS = "h-54";
const LIST_CLASSES = "flex h-full flex-col gap-3 overflow-y-auto pr-2 scrollbar-panel";
const ITEM_CLASSES = "flex shrink-0 items-center justify-between gap-4 rounded-lg border px-4 py-3";
// O prefixo da rota única de quem só usa o --target.
const ROOT_PREFIX = "/";
const BADGE_CLASSES = "rounded-sm px-2 py-1 text-label";

// Os backends do --target, com o estado de cada um e desde quando estão assim. Mudam a cada evento backend.
export function BackendList() {
    const backends = useTrafficSelector(selectBackends);
    return (
        <Panel title="Backends">
            <div className={CONTENT_HEIGHT_CLASS}>
                <BackendListContent backends={backends} />
            </div>
        </Panel>
    );
}

function BackendListContent({ backends }: Readonly<{ backends: readonly BackendStatus[] | undefined }>) {
    if (backends === undefined) return <EmptyNote>Aguardando o frevo.</EmptyNote>;
    if (backends.length === 0) return <ApplicationModeNote />;
    const showRoutes = backends.some(servesOwnPrefix);
    // Focável, para quem usa o teclado rolar a lista pelas setas.
    return (
        <ul tabIndex={0} className={LIST_CLASSES}>
            {backends.map((backend) => (
                <BackendItem key={backend.address} backend={backend} showRoutes={showRoutes} />
            ))}
        </ul>
    );
}

// Sem rotas configuradas, todo backend atende "/", e repetir isso em cada um não diria nada.
function servesOwnPrefix({ routes }: BackendStatus): boolean {
    return routes.some((prefix) => prefix !== ROOT_PREFIX);
}

function BackendItem({ backend, showRoutes }: Readonly<{ backend: BackendStatus; showRoutes: boolean }>) {
    const badge = BACKEND_STATE_BADGES[backend.state];
    return (
        <li className={ITEM_CLASSES}>
            <div>
                <p className="text-code text-ink">{backend.address}</p>
                <p className="text-code-sm text-ink-muted">
                    Desde {formatClockTime(backend.since)}
                    {showRoutes && ` · Rotas: ${backend.routes.join(", ")}`}
                </p>
            </div>
            <span className={joinClasses(BADGE_CLASSES, badge.classes)}>{badge.label}</span>
        </li>
    );
}

// Sem --target, o frevo atende pelas rotas da aplicação, e não há backend a mostrar.
function ApplicationModeNote() {
    return (
        <EmptyNote>
            Sem backends: o frevo está atendendo pelas rotas da aplicação. Para usá-lo como proxy, rode com{" "}
            <code className="text-code">--target</code>.
        </EmptyNote>
    );
}
