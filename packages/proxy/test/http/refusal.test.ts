import { describe, expect, it } from "vitest";
import { RESPOND_TO_REFUSAL } from "../../src/http/refusal.js";
import { STATUS_CODE } from "../../src/http/status.js";
import { buildRefusal } from "../support/refusal.js";

describe("RESPOND_TO_REFUSAL", () => {
  it("responde com o status e a explicação do parser, numa linha", () => {
    expect(RESPOND_TO_REFUSAL(buildRefusal())).toEqual({ status: STATUS_CODE.BAD_REQUEST, body: "Request line malformada\n" });
  });
});
