import type { ExchangeEvent } from "@frevo/events";

import { formatExchangeDuration, selectConfiguration, useTrafficSelector } from "../../../entities/traffic";
import { formatDuration, joinClasses } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";
import { failureNoteOf } from "../config/failure-notes";
import { describeTimeline, layOutSteps, STEP_TONE, stepDurationOf, type LaidOutStep, type StepTone } from "../lib/timeline";

const BAR_TONE_CLASSES: Readonly<Record<StepTone, string>> = {
    [STEP_TONE.NORMAL]: "bg-info",
    [STEP_TONE.SIMULATED]: "bg-warning",
    [STEP_TONE.FAILED]: "bg-danger",
    [STEP_TONE.ERROR_RESPONSE]: "bg-warning",
};
const IN_PROGRESS = "em andamento";
const FAILED_STEP_NOTE = " (a falha foi aqui)";

// Quanto cada passo levou e em que ponto da troca ele aconteceu, pelos tempos que o frevo mediu.
export function Timeline({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const configuration = useTrafficSelector(selectConfiguration);
    const note = failureNoteOf(exchange, configuration?.proxy?.timeouts);
    return (
        <Panel title="Linha do tempo" aside={describeTotal(exchange)}>
            <ul className="flex flex-col gap-2">
                {layOutSteps(describeTimeline(exchange)).map((step) => (
                    <StepRow key={step.label} step={step} />
                ))}
            </ul>
            {note !== undefined && <p className="pt-3 text-body-sm text-ink-muted">{note}</p>}
        </Panel>
    );
}

function describeTotal(exchange: ExchangeEvent): string {
    const duration = formatExchangeDuration(exchange);
    return exchange.timings.totalMs === undefined ? duration : `${duration} no total`;
}

// A barra é só para quem vê; o leitor de tela recebe o nome do passo, a duração e onde a falha foi.
function StepRow({ step }: Readonly<{ step: LaidOutStep }>) {
    const duration = stepDurationOf(step);
    return (
        <li className="grid grid-cols-[11rem_1fr_5.5rem] items-center gap-3 text-body-sm text-ink">
            <span>
                {step.label}
                {step.tone === STEP_TONE.FAILED && <span className="sr-only">{FAILED_STEP_NOTE}</span>}
            </span>
            <StepTrack step={step} />
            <span className="text-right text-code-sm text-ink-muted tabular-nums">
                {duration === undefined ? IN_PROGRESS : formatDuration(duration)}
            </span>
        </li>
    );
}

// A largura mínima deixa visível um passo curto demais para a escala, e o limite do começo a mantém dentro do trilho.
// Os valores vão pelo style do React, que a CSP permite: ele os escreve pela API do DOM.
function StepTrack({ step }: Readonly<{ step: LaidOutStep }>) {
    return (
        <span aria-hidden="true" className="relative h-2.5 overflow-hidden rounded-sm bg-surface-raised">
            <span
                className={joinClasses("absolute inset-y-0 min-w-1 rounded-sm", BAR_TONE_CLASSES[step.tone])}
                style={{ left: `min(${step.offsetPercent}%, 100% - 0.25rem)`, width: `${step.widthPercent}%` }}
            />
        </span>
    );
}
