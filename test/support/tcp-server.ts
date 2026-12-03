import type net from "node:net";
import { vi } from "vitest";

// Porta 0 pede ao sistema operacional qualquer porta livre, evitando conflito com o servidor de desenvolvimento.
const ANY_FREE_PORT = 0;
export const LOCALHOST = "127.0.0.1";

export function silenceServerLogs(): void {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
}

export async function listenOnFreePort(target: net.Server): Promise<number> {
  await new Promise<void>((resolve) => target.listen(ANY_FREE_PORT, LOCALHOST, resolve));
  return portOf(target.address());
}

export function closeServer(target: net.Server): Promise<void> {
  return new Promise((resolve) => target.close(() => resolve()));
}

export function connectionCount(target: net.Server): Promise<number> {
  return new Promise((resolve, reject) => {
    target.getConnections((error, count) => (error ? reject(error) : resolve(count)));
  });
}

function portOf(address: net.AddressInfo | string | null): number {
  if (isTcpAddress(address)) {
    return address.port;
  }
  throw new Error("O servidor não informou uma porta TCP");
}

// Um servidor TCP informa um objeto; um socket Unix ou um pipe do Windows, uma string; um servidor parado, null.
function isTcpAddress(address: net.AddressInfo | string | null): address is net.AddressInfo {
  return typeof address === "object" && address !== null;
}
