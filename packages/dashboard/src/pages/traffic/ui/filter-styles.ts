import { joinClasses } from "../../../shared/lib";

// Os campos da barra de filtros, como os do filtro de referência: sem rótulo visível (o nome vai no aria-label), com a
// borda forte que o design system pede para controles (3:1) e o fundo do cartão.
const FIELD_CLASSES = "h-9 rounded-md border border-border-strong bg-transparent text-ink";
// Sem a aparência do sistema, o select ganha a mesma altura e a mesma seta em qualquer navegador.
export const SELECT_CLASSES = joinClasses(FIELD_CLASSES, "w-full cursor-pointer appearance-none pr-9 pl-3 text-body-sm");
// A busca é num caminho, que é protocolo: em mono, como na lista. É o campo que encolhe quando falta espaço na barra,
// até uma largura em que ainda dá para digitar.
export const SEARCH_CLASSES = joinClasses(FIELD_CLASSES, "w-64 min-w-32 px-4 text-code placeholder:text-ink-muted");
