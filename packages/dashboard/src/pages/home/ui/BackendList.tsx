import type { BackendStatus } from "@frevo/events";
import { useId, type ReactNode } from "react";

import { useTrafficState, type TrafficData } from "../../../entities/traffic";
import { joinClasses } from "../../../shared/lib";
import { BACKEND_STATE_BADGES } from "../config/backend-states";
import { formatClockTime } from "../lib/clock-time";

const PANEL_CLASSES = "rounded-lg border bg-surface p-4";
// Cabem três backends; a partir do quarto, a lista rola por dentro, e o painel não muda de tamanho.
const CONTENT_HEIGHT_CLASS = "h-54";
const LIST_CLASSES = "flex h-full flex-col gap-3 overflow-y-auto pr-2 scrollbar-panel";
const ITEM_CLASSES = "flex shrink-0 items-center justify-between gap-4 rounded-lg border px-4 py-3";
const BADGE_CLASSES = "rounded-sm px-2 py-1 text-label";

// Os backends do --target, com o estado de cada um e desde quando estão assim. Mudam a cada evento backend.
export function BackendList() {
    const { traffic } = useTrafficState();
    const titleId = useId();
    return (
        <section aria-labelledby={titleId} className={PANEL_CLASSES}>
            <h2 id={titleId} className="pb-3 text-heading-2 text-ink">
                Backends
            </h2>
            <div className={CONTENT_HEIGHT_CLASS}>
                <BackendListContent traffic={traffic} />
            </div>
        </section>
    );
}

function BackendListContent({ traffic }: Readonly<{ traffic: TrafficData | undefined }>) {
    if (traffic === undefined) return <EmptyNote>Aguardando o frevo.</EmptyNote>;
    if (traffic.backends.length === 0) return <ApplicationModeNote />;
    // Focável, para quem usa o teclado rolar a lista pelas setas.
    return (
        <ul tabIndex={0} className={LIST_CLASSES}>
            {traffic.backends.map((backend) => (
                <BackendItem key={backend.address} backend={backend} />
            ))}
        </ul>
    );
}

function BackendItem({ backend }: Readonly<{ backend: BackendStatus }>) {
    const badge = BACKEND_STATE_BADGES[backend.state];
    return (
        <li className={ITEM_CLASSES}>
            <div>
                <p className="text-code text-ink">{backend.address}</p>
                <p className="text-code-sm text-ink-muted">Desde {formatClockTime(backend.since)}</p>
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

function EmptyNote({ children }: Readonly<{ children: ReactNode }>) {
    return <p className="text-body-sm text-ink-muted">{children}</p>;
}
