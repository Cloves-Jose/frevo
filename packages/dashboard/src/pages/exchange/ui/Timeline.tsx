import type { ExchangeEvent } from "@frevo/events";

import { formatElapsed, formatExchangeDuration, selectConfiguration, useTrafficSelector } from "../../../entities/traffic";
import { useLocale, useMessages } from "../../../shared/i18n";
import { joinClasses } from "../../../shared/lib";
import { Panel } from "../../../shared/ui/panel";
import { connectionNoteOf } from "../config/connection-notes";
import { failureNoteOf } from "../config/failure-notes";
import { EXCHANGE_MESSAGES } from "../i18n";
import { describeTimeline, layOutSteps, STEP_TONE, stepDurationOf, type LaidOutStep, type StepTone } from "../lib/timeline";

const BAR_TONE_CLASSES: Readonly<Record<StepTone, string>> = {
    [STEP_TONE.NORMAL]: "bg-info",
    [STEP_TONE.SIMULATED]: "bg-warning",
    [STEP_TONE.FAILED]: "bg-danger",
    [STEP_TONE.ERROR_RESPONSE]: "bg-warning",
};

// Quanto cada passo levou e em que ponto da troca ele aconteceu, pelos tempos que o frevo mediu.
export function Timeline({ exchange }: Readonly<{ exchange: ExchangeEvent }>) {
    const locale = useLocale();
    const { title, total } = useMessages(EXCHANGE_MESSAGES).timeline;
    const duration = formatExchangeDuration(exchange, locale);
    const configuration = useTrafficSelector(selectConfiguration);
    const failureNote = failureNoteOf(exchange, configuration?.proxy?.timeouts, locale);
    return (
        <Panel title={title} aside={exchange.timings.totalMs === undefined ? duration : total(duration)}>
            <ul className="flex flex-col gap-2">
                {layOutSteps(describeTimeline(exchange, locale)).map((step) => (
                    <StepRow key={step.label} step={step} />
                ))}
            </ul>
            <TimelineNote text={failureNote} />
            <TimelineNote text={connectionNoteOf(exchange, locale)} />
        </Panel>
    );
}

function TimelineNote({ text }: Readonly<{ text: string | undefined }>) {
    return text === undefined ? null : <p className="pt-3 text-body-sm text-ink-muted">{text}</p>;
}

// A barra é só para quem vê; o leitor de tela recebe o nome do passo, a duração e onde a falha foi.
function StepRow({ step }: Readonly<{ step: LaidOutStep }>) {
    const { failedHere } = useMessages(EXCHANGE_MESSAGES).timeline;
    return (
        <li className="grid grid-cols-[11rem_1fr_5.5rem] items-center gap-3 text-body-sm text-ink">
            <span>
                {step.label}
                {step.tone === STEP_TONE.FAILED && <span className="sr-only">{` ${failedHere}`}</span>}
            </span>
            <StepTrack step={step} />
            <span className="text-right text-code-sm text-ink-muted tabular-nums">
                {formatElapsed(stepDurationOf(step), useLocale())}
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
