import { createPerLocale, LOCALE, type Locale, type Localized } from "../i18n";

type ClockFields = Intl.DateTimeFormatOptions;

// De 0 a 23 em todos os idiomas, inclusive no inglês: o horário é comparado com o dos logs.
const CLOCK_TIME_FIELDS: ClockFields = { hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" };
const CLOCK_TIME_FORMATS = createPerLocale((locale) => new Intl.DateTimeFormat(locale, CLOCK_TIME_FIELDS));
const PRECISE_CLOCK_TIME_FORMATS = createPerLocale(
    (locale) => new Intl.DateTimeFormat(locale, { ...CLOCK_TIME_FIELDS, fractionalSecondDigits: 3 }),
);
const DAY_FORMATS = createPerLocale((locale) => new Intl.DateTimeFormat(locale, dayFieldsFor(locale)));
const TODAY: Localized<string> = {
    [LOCALE.PT_BR]: "Hoje",
    [LOCALE.EN]: "Today",
    [LOCALE.ES]: "Hoy",
};

// Em inglês, o mês por extenso: "12/10" é dezembro para uns e outubro para outros.
function dayFieldsFor(locale: Locale): ClockFields {
    return { day: "2-digit", month: locale === LOCALE.EN ? "short" : "2-digit" };
}

// O horário local de um instante ISO 8601, como num relógio: "14:02:51".
export function formatClockTime(isoTime: string, locale: Locale): string {
    return CLOCK_TIME_FORMATS[locale].format(new Date(isoTime));
}

// O mesmo horário com os milissegundos, para distinguir trocas do mesmo segundo: "14:02:51,481".
export function formatPreciseClockTime(isoTime: string, locale: Locale): string {
    return PRECISE_CLOCK_TIME_FORMATS[locale].format(new Date(isoTime));
}

interface DayAndTime {
    isoTime: string;
    now: Date;
}

// O horário com o dia, para quem chega por um link guardado: "Hoje, 14:02:51" ou "14/12, 14:02:51".
export function formatDayAndTime({ isoTime, now }: DayAndTime, locale: Locale): string {
    const instant = new Date(isoTime);
    const day = instant.toDateString() === now.toDateString() ? TODAY[locale] : DAY_FORMATS[locale].format(instant);
    return `${day}, ${CLOCK_TIME_FORMATS[locale].format(instant)}`;
}
