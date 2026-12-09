// Um campo opcional só entra no objeto quando tem valor. Com exactOptionalPropertyTypes, um campo presente com
// undefined não é o mesmo que um campo ausente, e não cabe num tipo que só o declara opcional.
export function optionalField<Name extends string, Value>(name: Name, value: Value | undefined): { [Key in Name]?: Value } {
    return value === undefined ? {} : ({ [name]: value } as { [Key in Name]?: Value });
}
