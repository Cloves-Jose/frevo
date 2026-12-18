export interface WordForms {
    one: string;
    other: string;
}

// A forma da palavra para a contagem: o singular só para um; zero e o resto no plural, como no português, no inglês e no espanhol.
export function pluralize(count: number, forms: Readonly<WordForms>): string {
    return count === 1 ? forms.one : forms.other;
}
