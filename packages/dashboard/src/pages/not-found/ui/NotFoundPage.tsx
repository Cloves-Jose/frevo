import { Link } from "react-router";

import { ROUTE_PATH } from "../../../shared/config";
import { useMessages } from "../../../shared/i18n";
import { PageTitle } from "../../../shared/ui/page-title";
import { NOT_FOUND_MESSAGES } from "../i18n/messages";

// Um endereço que o painel não conhece: o servidor devolve a página para qualquer caminho de tela, e quem decide
// que ele não existe é o roteador, aqui no navegador.
export function NotFoundPage() {
    const messages = useMessages(NOT_FOUND_MESSAGES);
    return (
        <PageTitle
            title={messages.title}
            subtitle={
                <>
                    {messages.explanation}{" "}
                    <Link to={ROUTE_PATH.OVERVIEW} className="text-accent-ink underline">
                        {messages.backToOverview}
                    </Link>
                </>
            }
        />
    );
}
