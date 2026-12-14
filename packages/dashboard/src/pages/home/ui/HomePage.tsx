import { MetricSummary } from "./MetricSummary"
import { ScreenStructure } from "../../../shared/ui/screenStructure"
import { TitlePage } from "../../../shared/ui/titlePage"
import { TransitionPage } from "../../../shared/ui/transitionPage"

export function HomePage() {
    return (
        <ScreenStructure>
            <TransitionPage>
                <TitlePage
                    title="Visão geral"
                    subtitle="O último minuto do tráfego que passou pelo frevo, atualizado a cada segundo."
                />
                <MetricSummary/>
            </TransitionPage>
        </ScreenStructure>
    )
}
