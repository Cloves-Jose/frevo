import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RequestDeadline } from "../../src/http/request-deadline.js";
import { ManualClock } from "../support/manual-clock.js";

const TIMEOUT_MS = 500;
const PART_OF_TIMEOUT_MS = 200;

let clock: ManualClock;
let deadline: RequestDeadline;

beforeEach(() => {
  vi.useFakeTimers();
  clock = new ManualClock();
  deadline = new RequestDeadline({ timeoutMs: TIMEOUT_MS, clock: clock.read });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("RequestDeadline", () => {
  it("avisa quando o prazo passa", () => {
    const onExpire = vi.fn();

    deadline.startIfStopped(onExpire);
    vi.advanceTimersByTime(TIMEOUT_MS);

    expect(onExpire).toHaveBeenCalledOnce();
  });

  it("não é renovado por um segundo início, para o cliente lento não adiá-lo", () => {
    const onExpire = vi.fn();

    deadline.startIfStopped(onExpire);
    vi.advanceTimersByTime(PART_OF_TIMEOUT_MS);
    deadline.startIfStopped(onExpire);
    vi.advanceTimersByTime(TIMEOUT_MS - PART_OF_TIMEOUT_MS);

    expect(onExpire).toHaveBeenCalledOnce();
  });

  it("parado, não avisa", () => {
    const onExpire = vi.fn();

    deadline.startIfStopped(onExpire);
    deadline.stop();
    vi.advanceTimersByTime(TIMEOUT_MS);

    expect(onExpire).not.toHaveBeenCalled();
  });

  it("recomeça do zero depois de parado", () => {
    const onExpire = vi.fn();

    deadline.startIfStopped(onExpire);
    vi.advanceTimersByTime(PART_OF_TIMEOUT_MS);
    deadline.stop();
    deadline.startIfStopped(onExpire);
    vi.advanceTimersByTime(TIMEOUT_MS - 1);

    expect(onExpire).not.toHaveBeenCalled();
  });

  it("diz quanto a requisição já esperou, desde o início", () => {
    deadline.startIfStopped(vi.fn());
    clock.advance(PART_OF_TIMEOUT_MS);

    expect(deadline.waitedMs()).toBe(PART_OF_TIMEOUT_MS);
  });

  it("conta a espera desde o primeiro início, e não desde o mais recente", () => {
    deadline.startIfStopped(vi.fn());
    clock.advance(PART_OF_TIMEOUT_MS);
    deadline.startIfStopped(vi.fn());
    clock.advance(PART_OF_TIMEOUT_MS);

    expect(deadline.waitedMs()).toBe(2 * PART_OF_TIMEOUT_MS);
  });

  it("sem uma requisição esperando, a espera é zero", () => {
    deadline.startIfStopped(vi.fn());
    clock.advance(PART_OF_TIMEOUT_MS);
    deadline.stop();

    expect(deadline.waitedMs()).toBe(0);
  });
});
