// A visão geral, ainda só com o título: os blocos (métricas, backends, último erro e últimas trocas) chegam na
// próxima etapa.
export function OverviewPage() {
    return (
        <div className="px-8 py-7">
            <header>
                <h1 className="text-2xl font-bold">Visão geral</h1>
                <p className="mt-1.5 text-sm text-muted-foreground">
                    O último minuto do tráfego que passou pelo frevo, atualizado a cada segundo.
                </p>
            </header>
        </div>
    );
}
