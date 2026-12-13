import { describe, expect, it } from "vitest";
import { conditionKind } from "./state-rules-editor";

describe("conditionKind", () => {
  it("reads the one condition a rule carries", () => {
    expect(conditionKind({ value: "on" })).toBe("value");
    expect(conditionKind({ value: "" })).toBe("value");
    expect(conditionKind({ regex: "^err" })).toBe("regex");
    expect(conditionKind({ above: 0 })).toBe("above");
    expect(conditionKind({ below: 50 })).toBe("below");
  });
  it("treats a rule without one as the catch-all", () => {
    expect(conditionKind({ icon: "mdi:x", color: "red" })).toBe("else");
  });
});
