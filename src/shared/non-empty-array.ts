// Uma lista com pelo menos um item, garantida pelo tipo: o primeiro item existe sempre, sem checar undefined.
export type NonEmptyArray<Item> = readonly [Item, ...Item[]];

export function isNonEmpty<Item>(items: readonly Item[]): items is NonEmptyArray<Item> {
    return items.length > 0;
}
