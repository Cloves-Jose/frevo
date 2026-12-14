const CLOCK_TIME_FORMAT = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

// O horário local de um instante ISO 8601, como num relógio: "14:02:51".
export function formatClockTime(isoTime: string): string {
    return CLOCK_TIME_FORMAT.format(new Date(isoTime));
}
