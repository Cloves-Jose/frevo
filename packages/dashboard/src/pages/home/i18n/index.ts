import { LOCALE, type Localized } from "../../../shared/i18n";
import { EN } from "./en";
import { ES } from "./es";
import type { HomeMessages } from "./home-messages";
import { PT_BR } from "./pt-BR";

export const HOME_MESSAGES: Localized<HomeMessages> = {
    [LOCALE.PT_BR]: PT_BR,
    [LOCALE.EN]: EN,
    [LOCALE.ES]: ES,
};

export type { HomeMessages } from "./home-messages";
