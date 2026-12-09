import net from "node:net";
import { fail, succeed, type Result } from "../shared/result.js";
import { serializeAuthority, type BackendAddress } from "./backend-address.js";
import { describeConnectionError } from "./backend-exchange.js";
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

// Sucesso é o handshake completo; a falha traz o motivo, com as mesmas dicas dos erros de conexão do proxy.
type ProbeResult = Result<void, string>;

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
        } else {
            this.health.markDown(backend, probe.error);
        }
    }
}

function connectBriefly(target: ProbeTarget): Promise<ProbeResult> {
    return closingAfterward(net.connect(target.backend.port, target.backend.host), (socket) => waitForConnection(socket, target));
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
        socket.setTimeout(target.timeoutMs, () => settle(fail(describeProbeTimeout(target))));
        socket.on("error", (error) => settle(fail(describeConnectionError(error, target.backend).message)));
    });
}

function describeProbeTimeout(target: ProbeTarget): string {
    return `O backend em ${serializeAuthority(target.backend)} não aceitou a conexão em ${target.timeoutMs} ms`;
}
