import type net from "node:net";
import { fail, succeed, type Result } from "../shared/result.js";
import type { BackendAddress } from "./backend-address.js";
import { connectToBackend } from "./backend-connection.js";
import { blamesBackend, describeConnectionError, describeConnectTimeout, type BackendFailure } from "./backend-failure.js";
import type { BackendHealth } from "./backend-health.js";

export interface ProbeSettings {
    // De quanto em quanto tempo todos os backends são sondados.
    intervalMs: number;
    // Quanto a sonda espera a conexão abrir. Menor que o intervalo, para que duas rodadas nunca se sobreponham.
    timeoutMs: number;
}

// Curto porque, em desenvolvimento, o backend reinicia o tempo todo (tsx watch, nodemon): ele volta ao rodízio
// no máximo 2 s depois de voltar a ouvir na porta.
export const DEFAULT_PROBE_SETTINGS: ProbeSettings = { intervalMs: 2_000, timeoutMs: 1_000 };

// O backend sondado e quanto esperar por ele.
interface ProbeTarget {
    backend: BackendAddress;
    timeoutMs: number;
}

// Sucesso é o handshake completo; a falha traz o motivo, com as mesmas dicas e tipos dos erros de conexão do proxy.
type ProbeResult = Result<void, BackendFailure>;

// A sonda ativa: abre uma conexão TCP com cada backend e a fecha em seguida, sem enviar nada. O handshake completo
// prova que há um processo ouvindo na porta; um RST (ECONNREFUSED), que não há. É ela que traz de volta ao rodízio
// um backend que voltou, coisa que o tráfego sozinho não descobre: um backend fora não recebe requisições.
export class HealthProbes {
    private timer: NodeJS.Timeout | undefined;

    constructor(
        private readonly health: BackendHealth,
        private readonly settings: ProbeSettings,
    ) {}

    // A primeira rodada é imediata: um backend que nem subiu sai do rodízio antes da primeira requisição. O unref
    // impede que a sondagem, sozinha, mantenha o processo vivo.
    start(): void {
        this.probeAll();
        this.timer = setInterval(() => this.probeAll(), this.settings.intervalMs).unref();
    }

    stop(): void {
        clearInterval(this.timer);
    }

    private probeAll(): void {
        this.health.listAll().forEach((backend) => void this.probeAndRecord(backend));
    }

    private async probeAndRecord(backend: BackendAddress): Promise<void> {
        const probe = await connectBriefly({ backend, timeoutMs: this.settings.timeoutMs });
        if (probe.ok) {
            this.health.markUp(backend);
        } else if (blamesBackend(probe.error)) {
            this.health.markDown(backend, probe.error);
        }
    }
}

function connectBriefly(target: ProbeTarget): Promise<ProbeResult> {
    return closingAfterward(connectToBackend(target.backend), (socket) => waitForConnection(socket, target));
}

// A conexão só serve para provar que o backend aceita conexões: fecha em qualquer desfecho.
async function closingAfterward(socket: net.Socket, use: (socket: net.Socket) => Promise<ProbeResult>): Promise<ProbeResult> {
    try {
        return await use(socket);
    } finally {
        socket.destroy();
    }
}

// Uma promessa só se resolve uma vez: o primeiro desfecho vale, e os eventos seguintes não mudam o resultado.
function waitForConnection(socket: net.Socket, target: ProbeTarget): Promise<ProbeResult> {
    return new Promise((settle) => {
        socket.once("connect", () => settle(succeed(undefined)));
        socket.setTimeout(target.timeoutMs, () => settle(fail(describeConnectTimeout(target.backend, target.timeoutMs))));
        socket.on("error", (error) => settle(fail(describeConnectionError(error, target.backend))));
    });
}
