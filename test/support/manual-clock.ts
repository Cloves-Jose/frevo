import type { Clock } from "../../src/proxy/token-bucket.js";

// Um relógio que só anda quando o teste manda: nada de esperar o tempo passar de verdade.
export class ManualClock {
  private now = 0;

  readonly read: Clock = () => this.now;

  advance(ms: number): void {
    this.now += ms;
  }
}
