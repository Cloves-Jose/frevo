import { LOCALE, type Localized } from "../../../shared/i18n";
import { EN } from "./en";
import { ES } from "./es";
import { PT_BR } from "./pt-BR";
import type { TrafficPageMessages } from "./traffic-page-messages";

export const TRAFFIC_PAGE_MESSAGES: Localized<TrafficPageMessages> = {
    [LOCALE.PT_BR]: PT_BR,
    [LOCALE.EN]: EN,
    [LOCALE.ES]: ES,
};

export type { ChoiceText, TrafficPageMessages } from "./traffic-page-messages";
