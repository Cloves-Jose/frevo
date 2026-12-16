import type { HttpServer } from "./server.js";
import type { Logger } from "./shared/logger.js";

// Os dois servidores do processo, e quanto esperar pelas requisições em andamento.
export interface ShutdownSettings {
    server: HttpServer;
    dashboard: HttpServer;
    deadlineMs: number;
    logger: Logger;
}

// O processo, do ponto de vista de quem o encerra: de onde vêm os sinais e como sair.
export interface ShutdownProcess {
    on(signal: NodeJS.Signals, listener: () => void): unknown;
    exit(code: number): void;
}

// Bem menor que os 10 s que o docker stop espera antes de matar o processo.
export const SHUTDOWN_DEADLINE_MS = 5_000;
const NO_DEADLINE_MS = 0;
const SUCCESS_EXIT_CODE = 0;
const FORCED_EXIT_CODE = 1;
// O SIGINT é o Ctrl+C; o SIGTERM, o docker stop, o systemd e o kill. Num contêiner, o processo 1 ignora um SIGTERM que
// não trata: sem isto, o docker stop esperaria os 10 s dele.
const SHUTDOWN_SIGNALS: readonly NodeJS.Signals[] = ["SIGINT", "SIGTERM"];

// O primeiro sinal encerra em ordem; o segundo é de quem não quer esperar.
export function shutDownOnSignals(settings: ShutdownSettings, target: ShutdownProcess = process): void {
    let shuttingDown = false;
    const receiveSignal = (): void => {
        if (shuttingDown) {
            return target.exit(FORCED_EXIT_CODE);
        }
        shuttingDown = true;
        void shutDown(settings).then(() => target.exit(SUCCESS_EXIT_CODE));
    };
    SHUTDOWN_SIGNALS.forEach((signal) => target.on(signal, receiveSignal));
}

// O dashboard por último, para o painel ver as trocas que ainda terminam, e sem prazo: o stream de eventos dele nunca
// acaba sozinho, e esperar por ele atrasaria todo encerramento com o painel aberto.
async function shutDown({ server, dashboard, deadlineMs, logger }: ShutdownSettings): Promise<void> {
    logger.info(`Encerrando: as requisições em andamento têm ${deadlineMs} ms para terminar (Ctrl+C de novo encerra na hora)`, { deadlineMs });
    const cutCount = await server.shutDown(deadlineMs);
    await dashboard.shutDown(NO_DEADLINE_MS);
    logEnd(cutCount, logger);
}

function logEnd(cutCount: number, logger: Logger): void {
    if (cutCount === 0) {
        return logger.info("Encerrado, sem interromper nenhuma requisição");
    }
    logger.warn(`Encerrado no fim do prazo, cortando as conexões ainda abertas: ${cutCount}`, { cutConnections: cutCount });
}
