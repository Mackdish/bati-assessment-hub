import { describe, expect, it } from "vitest";
import { nextReference } from "./references";

describe("nextReference", () => {
  it("continues the highest number in the series", () => {
    expect(nextReference("EV", ["EV-001", "EV-009", "ev-004", "OTHER-50", null])).toBe("EV-010");
    expect(nextReference("EV", [])).toBe("EV-001");
    expect(nextReference("EV", ["EV-1234"])).toBe("EV-1235");
  });
});
