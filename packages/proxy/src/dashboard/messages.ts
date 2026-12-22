import type { LocalizedText } from "../shared/localized-text.js";

// O que falta quando a pasta do build do painel não existe, e como resolver.
const MISSING_UI: LocalizedText = {
    "pt-BR": "o painel não foi compilado: rode npm run build, ou npm run dev:dashboard e abra http://localhost:5173",
    en: "the dashboard was not built: run npm run build, or npm run dev:dashboard and open http://localhost:5173",
    es: "el panel no está compilado: ejecuta npm run build, o npm run dev:dashboard y abre http://localhost:5173",
};

export const DASHBOARD_MESSAGES = {
    apiWithoutUi: {
        "pt-BR": `A API do dashboard está no ar, mas ${MISSING_UI["pt-BR"]}.`,
        en: `The dashboard API is up, but ${MISSING_UI.en}.`,
        es: `La API del panel está activa, pero ${MISSING_UI.es}.`,
    },
    listening: (url: string): LocalizedText => ({
        "pt-BR": `Dashboard em ${url}`,
        en: `Dashboard at ${url}`,
        es: `Panel en ${url}`,
    }),
    listeningWithoutUi: (url: string): LocalizedText => ({
        "pt-BR": `API do dashboard em ${url}, sem o painel: ${MISSING_UI["pt-BR"]}`,
        en: `Dashboard API at ${url}, without the page: ${MISSING_UI.en}`,
        es: `API del panel en ${url}, sin la página: ${MISSING_UI.es}`,
    }),
    portUnavailable: (port: number, cause: string): LocalizedText => ({
        "pt-BR": `O dashboard não subiu na porta ${port} (${cause}); o frevo continua sem ele`,
        en: `The dashboard did not start on port ${port} (${cause}); frevo continues without it`,
        es: `El panel no arrancó en el puerto ${port} (${cause}); frevo continúa sin él`,
    }),
    exposed: (host: string, publishedPort: string): LocalizedText => ({
        "pt-BR": `O painel escuta em ${host} e mostra cabeçalhos com credenciais. Num contêiner, publique a porta só na sua máquina: -p ${publishedPort}`,
        en: `The dashboard listens on ${host} and shows headers with credentials. In a container, publish the port only on your machine: -p ${publishedPort}`,
        es: `El panel escucha en ${host} y muestra cabeceras con credenciales. En un contenedor, publica el puerto solo en tu máquina: -p ${publishedPort}`,
    }),
    foreignHost: (localAddress: string, host: string): LocalizedText => ({
        "pt-BR": `O dashboard só atende pelo endereço local (localhost ou ${localAddress}); Host recebido: ${host}`,
        en: `The dashboard only answers on the local address (localhost or ${localAddress}); Host received: ${host}`,
        es: `El panel solo atiende en la dirección local (localhost o ${localAddress}); Host recibido: ${host}`,
    }),
    exchangeNotKept: (exchangeId: string): LocalizedText => ({
        "pt-BR": `A troca ${exchangeId} não está guardada para ser repetida: ela saiu das últimas 500, ou o frevo não a guardou (um WebSocket ou um corpo acima de 64 KiB)`,
        en: `Exchange ${exchangeId} is not kept for replay: it left the last 500, or frevo did not keep it (a WebSocket or a body over 64 KiB)`,
        es: `El intercambio ${exchangeId} no está guardado para repetirlo: salió de los últimos 500, o frevo no lo guardó (un WebSocket o un cuerpo de más de 64 KiB)`,
    }),
    foreignOrigin: (origin: string): LocalizedText => ({
        "pt-BR": `O dashboard só aceita pedidos das próprias páginas; Origin recebido: ${origin}`,
        en: `The dashboard only accepts requests from its own pages; Origin received: ${origin}`,
        es: `El panel solo acepta peticiones de sus propias páginas; Origin recibido: ${origin}`,
    }),
    slowReader: {
        "pt-BR": "O painel não leu os eventos no ritmo em que chegavam; ele reconecta pelo Last-Event-ID",
        en: "The dashboard did not read the events as fast as they arrived; it reconnects with Last-Event-ID",
        es: "El panel no leyó los eventos al ritmo en que llegaban; se reconecta con Last-Event-ID",
    },
};
