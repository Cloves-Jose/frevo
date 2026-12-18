import { describe, expect, it } from "vitest";
import { respondToRefusalsIn } from "../../src/http/refusal.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { TEST_LOCALE } from "../support/language.js";
import { buildRefusal } from "../support/refusal.js";

describe("respondToRefusalsIn", () => {
  it("responde com o status e a explicação do parser, numa linha", () => {
    expect(respondToRefusalsIn(TEST_LOCALE)(buildRefusal())).toEqual({ status: STATUS_CODE.BAD_REQUEST, body: "Request line malformada\n" });
  });
});
