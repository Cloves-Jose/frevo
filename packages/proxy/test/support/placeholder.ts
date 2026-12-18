import { isLocale } from "@frevo/events";

// Um argumento de mentira para qualquer mensagem: serve de texto, de número, de lista, de objeto e de outra mensagem, e
// aparece como «nome» onde for escrito, para o teste ver se todos os idiomas o usam.
export function placeholder(name: string): never {
  return new Proxy(() => undefined, {
    get: (_target, key) => readFrom(name, key),
    apply: () => placeholder(name),
  }) as never;
}

function readFrom(name: string, key: string | symbol): unknown {
  if (key === Symbol.toPrimitive) {
    return () => `«${name}»`;
  }
  // Uma mensagem dentro de outra é a mesma em todos os idiomas, para o teste compará-los.
  return placeholder(isLocale(key) ? name : `${name}.${String(key)}`);
}
