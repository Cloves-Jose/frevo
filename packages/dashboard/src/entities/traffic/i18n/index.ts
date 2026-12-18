import { LOCALE, type Localized } from "../../../shared/i18n";
import { EN } from "./en";
import { ES } from "./es";
import { PT_BR } from "./pt-BR";
import type { TrafficMessages } from "./traffic-messages";

export const TRAFFIC_MESSAGES: Localized<TrafficMessages> = {
    [LOCALE.PT_BR]: PT_BR,
    [LOCALE.EN]: EN,
    [LOCALE.ES]: ES,
};

export type { CauseText, TrafficMessages } from "./traffic-messages";
