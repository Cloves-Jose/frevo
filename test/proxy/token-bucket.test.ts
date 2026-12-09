import { describe, expect, it } from "vitest";
import { TokenBucket, type Clock, type RateLimit } from "../../src/proxy/token-bucket.js";

// Duas requisições de uma vez, repostas a uma por segundo.
const TWO_THEN_ONE_PER_SECOND: RateLimit = { capacity: 2, refillPerSecond: 1 };

// Um relógio que só anda quando o teste manda: nada de esperar o tempo passar de verdade.
class ManualClock {
  private now = 0;

  readonly read: Clock = () => this.now;

  advance(ms: number): void {
    this.now += ms;
  }
}

describe("TokenBucket", () => {
  it("começa cheio: aceita uma rajada do tamanho da capacidade", () => {
    const bucket = new TokenBucket(TWO_THEN_ONE_PER_SECOND, new ManualClock().read);

    expect([bucket.take().ok, bucket.take().ok]).toEqual([true, true]);
  });

  it("vazio, recusa dizendo quanto falta para a próxima ficha", () => {
    const clock = new ManualClock();
    const bucket = emptied(new TokenBucket(TWO_THEN_ONE_PER_SECOND, clock.read));
    clock.advance(250);

    expect(bucket.take()).toEqual({ ok: false, error: 750 });
  });

  it("repõe as fichas com o tempo", () => {
    const clock = new ManualClock();
    const bucket = emptied(new TokenBucket(TWO_THEN_ONE_PER_SECOND, clock.read));
    clock.advance(1_000);

    expect(bucket.take().ok).toBe(true);
  });

  it("não guarda mais fichas que a capacidade, por mais tempo que passe", () => {
    const clock = new ManualClock();
    const bucket = new TokenBucket(TWO_THEN_ONE_PER_SECOND, clock.read);
    clock.advance(60_000);

    expect([bucket.take().ok, bucket.take().ok, bucket.take().ok]).toEqual([true, true, false]);
  });

  it("não conta a recusa como uma ficha gasta", () => {
    const clock = new ManualClock();
    const bucket = emptied(new TokenBucket(TWO_THEN_ONE_PER_SECOND, clock.read));
    bucket.take();
    clock.advance(1_000);

    expect(bucket.take().ok).toBe(true);
  });

  it("só está cheio de novo quando todas as fichas voltaram", () => {
    const clock = new ManualClock();
    const bucket = emptied(new TokenBucket(TWO_THEN_ONE_PER_SECOND, clock.read));
    clock.advance(1_999);
    const fullTooSoon = bucket.isFull();
    clock.advance(1);

    expect([fullTooSoon, bucket.isFull()]).toEqual([false, true]);
  });
});

function emptied(bucket: TokenBucket): TokenBucket {
  bucket.take();
  bucket.take();
  return bucket;
}
