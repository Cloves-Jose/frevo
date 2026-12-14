import { Link } from "react-router";

import { ROUTE_PATH } from "../../../shared/config";
import { PageTitle } from "../../../shared/ui/page-title";

// Um endereço que o painel não conhece: o servidor devolve a página para qualquer caminho de tela, e quem decide
// que ele não existe é o roteador, aqui no navegador.
export function NotFoundPage() {
    return (
        <PageTitle
            title="Página não encontrada"
            subtitle={
                <>
                    O painel não tem uma tela neste endereço.{" "}
                    <Link to={ROUTE_PATH.OVERVIEW} className="text-accent-ink underline">
                        Voltar para a visão geral
                    </Link>
                </>
            }
        />
    );
}
