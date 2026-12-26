import { describe, expect, it } from "vitest";
import { readOnlyReason } from "./read-only";

const base = {
  demo: false,
  status: "In Progress",
  paused: false,
  isSuperAdmin: false,
  isAssigned: true,
  canManage: false,
};

describe("readOnlyReason", () => {
  it("is null when the caller can score", () => {
    expect(readOnlyReason(base)).toBeNull();
    expect(readOnlyReason({ ...base, isAssigned: false, isSuperAdmin: true })).toBeNull();
  });
  it("explains a draft and offers the fix to administrators", () => {
    expect(readOnlyReason({ ...base, status: "Draft", canManage: true })).toMatchObject({
      title: "Scores can't be entered yet: this assessment is Draft",
      fix: "edit-assessment",
    });
    expect(readOnlyReason({ ...base, status: "Draft" })?.fix).toBeUndefined();
  });
  it("explains completed, paused and unassigned cases", () => {
    expect(readOnlyReason({ ...base, status: "Completed" })?.title).toMatch(/Completed/);
    expect(readOnlyReason({ ...base, paused: true })?.title).toBe("Scoring is paused");
    expect(readOnlyReason({ ...base, isAssigned: false })?.title).toMatch(/not an assessor/);
  });
});
