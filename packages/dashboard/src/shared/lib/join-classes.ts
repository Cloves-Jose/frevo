// Uma classe que só entra em certos estados: a expressão vale false (ou undefined) quando ela fica de fora.
export type ClassName = string | false | undefined;

// As classes de um elemento numa string só, sem as que ficaram de fora: `joinClasses("item", active && "item-active")`.
export function joinClasses(...classNames: readonly ClassName[]): string {
    return classNames.filter(isPresent).join(" ");
}

function isPresent(className: ClassName): className is string {
    return typeof className === "string" && className !== "";
}
