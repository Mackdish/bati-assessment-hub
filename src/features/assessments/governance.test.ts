import { describe, expect, it } from "vitest";
import {
  SCOPE_ELEMENTS,
  STANDARD_ATTESTATIONS,
  normaliseScope,
  normaliseTeam,
  suggestPrior,
} from "./governance";

describe("assessment governance", () => {
  it("always returns the ten scope elements, keeping saved answers", () => {
    const scope = normaliseScope([
      { element: "AI Models", included: true, notes: "Credit scoring models" },
      { element: "Not a real element", included: true },
    ]);
    expect(scope.map((s) => s.element)).toEqual([...SCOPE_ELEMENTS]);
    expect(scope.find((s) => s.element === "AI Models")).toEqual({
      element: "AI Models",
      included: true,
      notes: "Credit scoring models",
    });
    expect(scope.find((s) => s.element === "Agentic AI")?.included).toBeNull();
  });
  it("keeps only known team roles with a name", () => {
    expect(
      normaliseTeam({ assessment_lead: "  Jane Doe ", dpo: "", hacker: "x", ciso: 3 }),
    ).toEqual({ assessment_lead: "Jane Doe" });
  });
  it("suggests the latest completed assessment of the same organisation", () => {
    const assessments = [
      {
        id: "a",
        organization_id: "o",
        reference: "BATI-A",
        lifecycle_status: "Completed",
        reference_date: "2025-12-31",
        latest_score_run_id: "r1",
      },
      {
        id: "b",
        organization_id: "o",
        reference: "BATI-B",
        lifecycle_status: "Closed",
        reference_date: "2026-06-30",
        latest_score_run_id: "r2",
      },
      {
        id: "c",
        organization_id: "o",
        reference: "BATI-C",
        lifecycle_status: "In Progress",
        reference_date: "2026-12-31",
        latest_score_run_id: null,
      },
      {
        id: "d",
        organization_id: "x",
        reference: "BATI-D",
        lifecycle_status: "Completed",
        reference_date: "2027-01-31",
        latest_score_run_id: "r3",
      },
    ];
    const runs = [
      { id: "r1", final_score: 61 },
      { id: "r2", final_score: "72.5" },
    ];
    expect(suggestPrior(assessments, runs, "o")).toEqual({ reference: "BATI-B", score: 72.5 });
    expect(suggestPrior(assessments, runs, "o", "b")).toEqual({ reference: "BATI-A", score: 61 });
    expect(suggestPrior(assessments, runs, "none")).toBeNull();
  });
  it("has the workbook's attestation for each sign-off stage", () => {
    expect(Object.keys(STANDARD_ATTESTATIONS)).toEqual([
      "assessor",
      "independent_reviewer",
      "management_attestation",
      "board_committee",
    ]);
    for (const text of Object.values(STANDARD_ATTESTATIONS))
      expect(text.length).toBeGreaterThan(20);
  });
});
