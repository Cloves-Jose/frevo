import { ArrowRight, X, type LucideIcon } from "lucide-react";

import { joinClasses } from "../../../shared/lib";
import { backendLabelOf, FAILED_PART_DESCRIPTIONS, failedPartOf, PATH_PART, type PathPart } from "../lib/failure-path";
import type { FailedExchange } from "../lib/last-failure";

const TONE = {
    OK: "ok",
    FAILED: "failed",
} as const;

type Tone = (typeof TONE)[keyof typeof TONE];

const NODE_BASE_CLASSES = "rounded-sm border px-2 py-1 text-code-sm";
const NODE_TONE_CLASSES: Record<Tone, string> = {
    [TONE.OK]: "border-border-strong text-ink",
    [TONE.FAILED]: "border-danger text-danger",
};
const LINK_ICONS: Record<Tone, LucideIcon> = { [TONE.OK]: ArrowRight, [TONE.FAILED]: X };
const LINK_TONE_CLASSES: Record<Tone, string> = { [TONE.OK]: "text-ink-muted", [TONE.FAILED]: "text-danger" };

// O caminho da requisição, cliente → frevo → backend, com um X onde ela falhou. O desenho é só para quem vê; o leitor
// de tela recebe a mesma informação numa frase.
export function FailurePath({ exchange }: Readonly<{ exchange: FailedExchange }>) {
    const failedPart = failedPartOf(exchange);
    const backend = backendLabelOf(exchange);
    const toneOf = (part: PathPart): Tone => (part === failedPart ? TONE.FAILED : TONE.OK);
    return (
        <div>
            <p className="sr-only">{FAILED_PART_DESCRIPTIONS[failedPart]}</p>
            <div aria-hidden="true" className="flex flex-wrap items-center gap-2">
                <PathNode label="cliente" tone={TONE.OK} />
                <PathLink tone={toneOf(PATH_PART.CLIENT_LINK)} />
                <PathNode label="frevo" tone={toneOf(PATH_PART.FREVO)} />
                {backend !== undefined && <BackendHop label={backend} tone={toneOf(PATH_PART.BACKEND_LINK)} />}
            </div>
        </div>
    );
}

// A ligação com o backend e ele mesmo falham juntos: o X na seta e a borda no backend.
function BackendHop({ label, tone }: Readonly<{ label: string; tone: Tone }>) {
    return (
        <>
            <PathLink tone={tone} />
            <PathNode label={label} tone={tone} />
        </>
    );
}

function PathNode({ label, tone }: Readonly<{ label: string; tone: Tone }>) {
    return <span className={joinClasses(NODE_BASE_CLASSES, NODE_TONE_CLASSES[tone])}>{label}</span>;
}

function PathLink({ tone }: Readonly<{ tone: Tone }>) {
    const Icon = LINK_ICONS[tone];
    return <Icon className={joinClasses("size-4", LINK_TONE_CLASSES[tone])} />;
}
