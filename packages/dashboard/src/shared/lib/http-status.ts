// RFC 9110 §15: a classe de um status é o primeiro dígito. O 1xx não chega a ser uma resposta final, e um status fora
// das classes (o proxy repassa o que o backend mandar) não tem significado: os dois ficam neutros.
export const STATUS_CLASS = {
    NEUTRAL: "neutral",
    SUCCESS: "success",
    REDIRECTION: "redirection",
    CLIENT_ERROR: "client-error",
    SERVER_ERROR: "server-error",
} as const;

export type StatusClass = (typeof STATUS_CLASS)[keyof typeof STATUS_CLASS];

const STATUSES_PER_CLASS = 100;
const STATUS_CLASS_BY_DIGIT: Readonly<Partial<Record<number, StatusClass>>> = {
    2: STATUS_CLASS.SUCCESS,
    3: STATUS_CLASS.REDIRECTION,
    4: STATUS_CLASS.CLIENT_ERROR,
    5: STATUS_CLASS.SERVER_ERROR,
};

export function statusClassOf(status: number): StatusClass {
    return STATUS_CLASS_BY_DIGIT[Math.floor(status / STATUSES_PER_CLASS)] ?? STATUS_CLASS.NEUTRAL;
}
