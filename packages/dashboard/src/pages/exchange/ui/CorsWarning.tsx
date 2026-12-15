import type { CorsBlock } from "../../../entities/traffic";
import { Panel } from "../../../shared/ui/panel";
import { CORS_REFERENCE_URL, explainCorsBlock } from "../config/cors-explanations";

// O bloqueio acontece no navegador, depois que a resposta chegou: para o frevo e para o backend, a troca deu certo.
export function CorsWarning({ block }: Readonly<{ block: CorsBlock }>) {
    const { whatHappened, whatToDo } = explainCorsBlock(block);
    return (
        <Panel title="Bloqueada pelo navegador (CORS)">
            <div className="flex flex-col gap-2 rounded-lg bg-surface-raised p-4 text-body wrap-anywhere text-ink">
                <p className="text-body-sm font-semibold">
                    A página de <code className="text-code">{block.origin}</code> não consegue ler esta resposta
                </p>
                <p>{whatHappened}</p>
                <p>
                    <strong className="font-semibold">O que fazer:</strong> {whatToDo}
                </p>
                <p className="text-body-sm text-ink-muted">
                    O frevo deduz o bloqueio pelos cabeçalhos. A regra só vale para navegadores: no curl, a mesma chamada funciona.
                </p>
                <a href={CORS_REFERENCE_URL} target="_blank" rel="noreferrer" className="w-fit text-body-sm text-accent-ink underline">
                    Entenda o CORS
                </a>
            </div>
        </Panel>
    );
}
