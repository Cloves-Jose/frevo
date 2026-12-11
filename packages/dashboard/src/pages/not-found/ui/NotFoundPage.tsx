import { Link } from "react-router";

import { ROUTE_PATH } from "../../../shared/config";

// Um endereço que o painel não conhece: o servidor devolve a página para qualquer caminho de tela, e quem decide
// que ele não existe é o roteador, aqui no navegador.
export function NotFoundPage() {
    return (
        <div className="px-8 py-7">
            <h1 className="text-2xl font-bold">Página não encontrada</h1>
            <p className="mt-1.5 text-sm text-muted-foreground">
                O painel não tem uma tela neste endereço.{" "}
                <Link to={ROUTE_PATH.OVERVIEW} className="text-primary underline">
                    Voltar para a visão geral
                </Link>
            </p>
        </div>
    );
}
