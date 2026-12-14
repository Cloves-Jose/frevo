import { describe, expect, it } from "vitest";

import { STATUS_CLASS, statusClassOf } from "../../../../src/pages/home/lib/http-status";

describe("statusClassOf", () => {
  it("classifica o status pelo primeiro dígito", () => {
    expect([204, 302, 404, 503].map(statusClassOf)).toEqual([
      STATUS_CLASS.SUCCESS,
      STATUS_CLASS.REDIRECTION,
      STATUS_CLASS.CLIENT_ERROR,
      STATUS_CLASS.SERVER_ERROR,
    ]);
  });

  it("deixa neutros o 1xx e um status fora das classes", () => {
    expect([101, 799].map(statusClassOf)).toEqual([STATUS_CLASS.NEUTRAL, STATUS_CLASS.NEUTRAL]);
  });
});
