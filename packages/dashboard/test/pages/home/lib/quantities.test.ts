import { describe, expect, it } from "vitest";

import { formatBytes, formatDuration } from "../../../../src/pages/home/lib/quantities";

describe("formatDuration", () => {
  it("usa milissegundos abaixo de um segundo", () => {
    expect(formatDuration(23)).toBe("23 ms");
  });

  it("usa segundos a partir de um segundo, com uma casa decimal", () => {
    expect(formatDuration(1234)).toBe("1,2 s");
  });
});

describe("formatBytes", () => {
  it("usa bytes abaixo de 1 KiB, inclusive o zero", () => {
    expect([0, 512].map(formatBytes)).toEqual(["0 B", "512 B"]);
  });

  it("usa a maior unidade em potências de 1024", () => {
    expect([4198, 3 * 1024 * 1024].map(formatBytes)).toEqual(["4,1 KiB", "3 MiB"]);
  });
});
