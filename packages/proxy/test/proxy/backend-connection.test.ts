import net from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { connectToBackend, shareLookups } from "../../src/proxy/backend-connection.js";

type Resolve = Parameters<typeof shareLookups>[0];

const OPTIONS = { all: true };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("connectToBackend", () => {
  it("envia cada escrita na hora, sem esperar a confirmação da anterior", () => {
    const setNoDelay = vi.spyOn(net.Socket.prototype, "setNoDelay");

    const socket = connectToBackend({ host: "127.0.0.1", port: 9 }).on("error", () => undefined);
    socket.destroy();

    expect(setNoDelay).toHaveBeenCalledExactlyOnceWith(true);
  });
});

describe("shareLookups", () => {
  it("consulta uma vez só o nome pedido várias vezes ao mesmo tempo, e responde a todos", () => {
    const resolve = vi.fn<Resolve>();
    const lookup = shareLookups(resolve);
    const [first, second] = [vi.fn(), vi.fn()];

    lookup("api", OPTIONS, first);
    lookup("api", OPTIONS, second);
    answer(resolve, "10.0.0.1");

    expect([resolve.mock.calls.length, first.mock.calls, second.mock.calls]).toEqual([1, [[null, "10.0.0.1", 4]], [[null, "10.0.0.1", 4]]]);
  });

  it("consulta de novo depois da resposta, porque o endereço pode ter mudado", () => {
    const resolve = vi.fn<Resolve>();
    const lookup = shareLookups(resolve);

    lookup("api", OPTIONS, vi.fn());
    answer(resolve, "10.0.0.1");
    lookup("api", OPTIONS, vi.fn());

    expect(resolve).toHaveBeenCalledTimes(2);
  });

  it("não faz um nome esperar por outro", () => {
    const resolve = vi.fn<Resolve>();
    const lookup = shareLookups(resolve);

    lookup("parado", OPTIONS, vi.fn());
    lookup("api", OPTIONS, vi.fn());

    expect(resolve.mock.calls.map(([hostname]) => hostname)).toEqual(["parado", "api"]);
  });
});

function answer(resolve: ReturnType<typeof vi.fn<Resolve>>, address: string): void {
  resolve.mock.calls[0]?.[2](null, address, 4);
}
