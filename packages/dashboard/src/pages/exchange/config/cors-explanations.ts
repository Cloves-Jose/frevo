import type { CorsBlock } from "../../../entities/traffic";
import type { Locale } from "../../../shared/i18n";
import { EXCHANGE_MESSAGES, type CorsExplanation } from "../i18n";

// O que falta na resposta bloqueada e o que configurar no backend.
export function explainCorsBlock(block: CorsBlock, locale: Locale): CorsExplanation {
    return EXCHANGE_MESSAGES[locale].cors.problems[block.problem](block);
}
