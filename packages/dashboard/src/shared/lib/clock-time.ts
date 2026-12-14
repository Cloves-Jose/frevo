const CLOCK_TIME_FIELDS = { hour: "2-digit", minute: "2-digit", second: "2-digit" } as const;
const CLOCK_TIME_FORMAT = new Intl.DateTimeFormat("pt-BR", CLOCK_TIME_FIELDS);
const PRECISE_CLOCK_TIME_FORMAT = new Intl.DateTimeFormat("pt-BR", { ...CLOCK_TIME_FIELDS, fractionalSecondDigits: 3 });

// O horário local de um instante ISO 8601, como num relógio: "14:02:51".
export function formatClockTime(isoTime: string): string {
    return CLOCK_TIME_FORMAT.format(new Date(isoTime));
}

// O mesmo horário com os milissegundos, para distinguir trocas do mesmo segundo: "14:02:51,481".
export function formatPreciseClockTime(isoTime: string): string {
    return PRECISE_CLOCK_TIME_FORMAT.format(new Date(isoTime));
}
