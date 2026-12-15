const CLOCK_TIME_FIELDS = { hour: "2-digit", minute: "2-digit", second: "2-digit" } as const;
const CLOCK_TIME_FORMAT = new Intl.DateTimeFormat("pt-BR", CLOCK_TIME_FIELDS);
const PRECISE_CLOCK_TIME_FORMAT = new Intl.DateTimeFormat("pt-BR", { ...CLOCK_TIME_FIELDS, fractionalSecondDigits: 3 });
const DAY_FORMAT = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });
const TODAY = "Hoje";

// O horário local de um instante ISO 8601, como num relógio: "14:02:51".
export function formatClockTime(isoTime: string): string {
    return CLOCK_TIME_FORMAT.format(new Date(isoTime));
}

// O mesmo horário com os milissegundos, para distinguir trocas do mesmo segundo: "14:02:51,481".
export function formatPreciseClockTime(isoTime: string): string {
    return PRECISE_CLOCK_TIME_FORMAT.format(new Date(isoTime));
}

// O horário com o dia, para quem chega por um link guardado: "Hoje, 14:02:51" ou "14/12, 14:02:51".
export function formatDayAndTime(isoTime: string, now: Date): string {
    const instant = new Date(isoTime);
    const day = instant.toDateString() === now.toDateString() ? TODAY : DAY_FORMAT.format(instant);
    return `${day}, ${CLOCK_TIME_FORMAT.format(instant)}`;
}
