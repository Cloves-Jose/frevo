import { describe, expect, it } from "vitest";
import { matchesPrefix } from "../../src/proxy/route.js";

describe("matchesPrefix", () => {
  it.each([
    { target: "/api", prefix: "/api" },
    { target: "/api/users?page=2", prefix: "/api" },
    { target: "/api?page=2", prefix: "/api" },
    { target: "/qualquer", prefix: "/" },
    { target: "*", prefix: "/" },
  ])("$target está em $prefix", ({ target, prefix }) => {
    expect(matchesPrefix(target, prefix)).toBe(true);
  });

  it.each([
    { target: "/apis", prefix: "/api" },
    { target: "/v1/api", prefix: "/api" },
    { target: "/API", prefix: "/api" },
  ])("$target não está em $prefix", ({ target, prefix }) => {
    expect(matchesPrefix(target, prefix)).toBe(false);
  });
});
