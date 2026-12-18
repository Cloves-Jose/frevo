import { LOCALE, type Localized } from "../../../shared/i18n";
import { EN } from "./en";
import { ES } from "./es";
import type { ExchangeMessages } from "./exchange-messages";
import { PT_BR } from "./pt-BR";

export const EXCHANGE_MESSAGES: Localized<ExchangeMessages> = {
    [LOCALE.PT_BR]: PT_BR,
    [LOCALE.EN]: EN,
    [LOCALE.ES]: ES,
};

export type { CorsExplanation, FailureNoteMessages, SummaryMessages, TimelineStepMessages } from "./exchange-messages";
