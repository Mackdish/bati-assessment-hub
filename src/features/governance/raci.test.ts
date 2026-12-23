import { describe, expect, it } from "vitest";
import { DEFAULT_RACI, RACI_ACTIVITIES, effectiveRaci, raciIssues } from "./raci";

describe("RACI", () => {
  it("has the workbook's 13 activities and a consistent default", () => {
    expect(RACI_ACTIVITIES).toHaveLength(13);
    expect(DEFAULT_RACI["AI security assessment"]!["CISO/Technology"]).toBe("R/A");
    expect(raciIssues(DEFAULT_RACI)).toEqual([]);
  });

  it("applies saved values over the defaults and ignores invalid ones", () => {
    const raci = effectiveRaci({
      "Approve AI strategy": { Board: "C", "Executive AI Committee": "A/R" },
    });
    expect(raci["Approve AI strategy"]!["Board"]).toBe("C");
    expect(raci["Approve AI strategy"]!["Executive AI Committee"]).toBe("R");
    expect(raciIssues(raci)[0]).toMatch(/Approve AI strategy: 0 accountable/);
  });
});
