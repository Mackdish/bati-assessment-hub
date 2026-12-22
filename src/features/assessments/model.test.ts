import { describe, it, expect } from "vitest";
import {
  sourceMethodology,
  completion,
  evaluationSchema,
  assessmentSchema,
  statuses,
} from "./model";
describe("Phase 2 methodology preservation", () => {
  it("includes 120 unique workbook controls", () => {
    expect(sourceMethodology.controls).toHaveLength(120);
    expect(new Set(sourceMethodology.controls.map((c) => c.control_id)).size).toBe(120);
  });
  it("includes exactly ten services with twelve controls each", () => {
    expect(sourceMethodology.services).toHaveLength(10);
    for (const s of sourceMethodology.services)
      expect(sourceMethodology.controls.filter((c) => c.service_id === s.id)).toHaveLength(12);
  });
  it("preserves the first workbook control exactly", () => {
    const c = sourceMethodology.controls[0];
    expect(c?.control_id).toBe("AI-REG-01");
    expect(c?.requirement).toBe(
      "Identify every regulator, licence, product and jurisdiction applicable to AI use.",
    );
    expect(c?.minimum_evidence).toBe("Regulatory obligations register; licence map");
    expect(c?.critical).toBe(true);
    expect(c?.risk_weight).toBe(2);
  });
  it("accepts only integer scores from 0 to 4", () => {
    const score = evaluationSchema.shape.score;
    for (const n of [0, 1, 2, 3, 4]) expect(score.safeParse(n).success).toBe(true);
    for (const n of [-1, 5, 1.5]) expect(score.safeParse(n).success).toBe(false);
  });
  it("accepts the three required applicability choices", () => {
    const a = evaluationSchema.shape.applicability;
    for (const v of ["Yes", "No", "Not Yet Determined"]) expect(a.safeParse(v).success).toBe(true);
    expect(a.safeParse("Maybe").success).toBe(false);
  });
  it("counts absent score zero as assessed and excludes N/A without losing completion", () => {
    const c = [
      { id: "a", service_id: "s" },
      { id: "b", service_id: "s" },
      { id: "c", service_id: "s" },
    ];
    expect(
      completion(c, [
        { control_id: "a", applicability: "Yes", score: 0 },
        { control_id: "b", applicability: "No", score: null },
        { control_id: "c", applicability: "Not Yet Determined", score: 3 },
      ]),
    ).toEqual({ total: 3, assessed: 2, excluded: 1, applicable: 1, outstanding: 1, percent: 67 });
  });
  it("keeps the six required lifecycle statuses", () =>
    expect(statuses).toEqual([
      "Draft",
      "Scheduled",
      "In Progress",
      "Pending Review",
      "Completed",
      "Closed",
    ]));
});
