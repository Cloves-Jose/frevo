import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import type { HttpServer } from "../src/server.js";
import { shutDownOnSignals } from "../src/shutdown.js";
import { LogBook } from "./support/log-book.js";

const DEADLINE_MS = 5_000;

// Um processo que recebe sinais do teste e anota com que código sairia, sem sair.
class FakeProcess extends EventEmitter {
  readonly exit = vi.fn<(code: number) => void>();
}

class Scenario {
  readonly target = new FakeProcess();
  readonly logger = new LogBook();
  readonly steps: string[] = [];

  constructor(shutDownServer: () => Promise<number> = async () => 0) {
    const server = this.serverNamed("proxy", shutDownServer);
    const dashboard = this.serverNamed("dashboard", async () => 0);
    shutDownOnSignals({ server, dashboard, deadlineMs: DEADLINE_MS, logger: this.logger }, this.target);
  }

  private serverNamed(name: string, shutDown: () => Promise<number>): HttpServer {
    const recordAndShutDown = (deadlineMs: number): Promise<number> => {
      this.steps.push(`${name} em ${deadlineMs}`);
      return shutDown();
    };
    return { shutDown: recordAndShutDown } as unknown as HttpServer;
  }
}

describe("shutDownOnSignals", () => {
  it.each(["SIGINT", "SIGTERM"])("no %s, encerra o proxy com o prazo, depois o dashboard na hora, e sai sem erro", async (signal) => {
    const { target, steps } = new Scenario();
    target.emit(signal);

    await vi.waitFor(() => expect(target.exit).toHaveBeenCalledExactlyOnceWith(0));
    expect(steps).toEqual([`proxy em ${DEADLINE_MS}`, "dashboard em 0"]);
  });

  it("no segundo sinal, sai na hora, com erro", () => {
    const { target } = new Scenario(() => new Promise(() => undefined));
    target.emit("SIGINT");
    expect(target.exit).not.toHaveBeenCalled();

    target.emit("SIGINT");

    expect(target.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("avisa quantas conexões cortou no fim do prazo", async () => {
    const { target, logger } = new Scenario(async () => 2);
    target.emit("SIGTERM");

    await vi.waitFor(() => expect(logger.last()).toMatchObject({ level: "warn", fields: { cutConnections: 2 } }));
  });
});
