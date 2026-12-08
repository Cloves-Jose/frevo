import { describe, expect, it } from "vitest";
import { groupFields } from "../../src/http/fields.js";

describe("groupFields", () => {
  it("guarda cada valor de um campo repetido separadamente, na ordem em que chegaram", () => {
    const fields = [
      { name: "set-cookie", value: "a=1; Expires=Wed, 09 Jun 2027 10:18:14 GMT" },
      { name: "content-type", value: "text/html" },
      { name: "set-cookie", value: "b=2" },
    ];

    expect(groupFields(fields)).toEqual(
      new Map([
        ["set-cookie", ["a=1; Expires=Wed, 09 Jun 2027 10:18:14 GMT", "b=2"]],
        ["content-type", ["text/html"]],
      ]),
    );
  });
});
