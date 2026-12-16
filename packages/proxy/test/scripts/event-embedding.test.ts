import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { embedEvents } from "../../scripts/event-embedding.ts";

describe("embedEvents", () => {
  let root: string;
  let distDirectory: string;

  beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "frevo-embedding-"));
    distDirectory = path.join(root, "dist");
    write("events/index.js", 'export * from "./exchange.js";');
    write("dist/index.js", 'import { PHASE } from "@frevo/events";');
    write("dist/proxy/board.js", 'import { STATE } from "@frevo/events";');
    write("dist/proxy/board.d.ts", 'import type { State } from "@frevo/events";');
    write("dist/proxy/board.js.map", '{"sourcesContent":["\\"@frevo/events\\""]}');
    embedEvents({ distDirectory, eventsDirectory: path.join(root, "events") });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  it("leva uma cópia do formato dos eventos, sem alterá-la", () => {
    expect(read("dist/events/index.js")).toBe('export * from "./exchange.js";');
  });

  it.each([
    { file: "dist/index.js", expected: 'import { PHASE } from "./events/index.js";' },
    { file: "dist/proxy/board.js", expected: 'import { STATE } from "../events/index.js";' },
    { file: "dist/proxy/board.d.ts", expected: 'import type { State } from "../events/index.js";' },
  ])("aponta os imports de $file para a cópia", ({ file, expected }) => {
    expect(read(file)).toBe(expected);
  });

  it("não mexe no que não é código compilado", () => {
    expect(read("dist/proxy/board.js.map")).toContain("@frevo/events");
  });

  function write(name: string, content: string): void {
    const file = path.join(root, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }

  function read(name: string): string {
    return readFileSync(path.join(root, name), "utf8");
  }
});
