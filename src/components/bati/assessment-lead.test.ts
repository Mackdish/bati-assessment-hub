import { describe, expect, it } from "vitest";
import { leadMissingMessage, needsLead, personName } from "./assessment-management";

const assessors = [{ id: "u1", display_name: "Sant Czola (Organisation admin)" }];

describe("lead assessor checks", () => {
  it("strips the role from a display name", () => {
    expect(personName("Sant Czola (Organisation admin)")).toBe("Sant Czola");
  });
  it("needs a lead only for Scheduled and In Progress", () => {
    expect(needsLead({ lifecycle_status: "Draft", lead_id: "" })).toBe(false);
    expect(needsLead({ lifecycle_status: "In Progress", lead_id: "" })).toBe(true);
    expect(needsLead({ lifecycle_status: "In Progress", lead_id: "u1" })).toBe(false);
  });
  it("names the person when only the report name was typed", () => {
    const msg = leadMissingMessage(
      { lifecycle_status: "In Progress", assessment_team: { assessment_lead: "sant czola" } },
      assessors,
    );
    expect(msg).toContain('Choose Sant Czola in the "Lead assessor" list');
  });
  it("gives the general instruction otherwise", () => {
    expect(
      leadMissingMessage({ lifecycle_status: "Scheduled", assessment_team: {} }, assessors),
    ).toContain("before setting the assessment to Scheduled");
  });
});
