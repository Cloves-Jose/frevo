// Todos os valores que um byte pode assumir, de 0x00 a 0xff: o conteúdo binário mais exigente para um teste.
const BYTE_VALUE_COUNT = 256;

export const ALL_BYTE_VALUES = Buffer.from(Array.from({ length: BYTE_VALUE_COUNT }, (_, byte) => byte));
