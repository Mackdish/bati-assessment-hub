import { describe, expect, it } from "vitest";
import { sourceMethodology } from "./model";
import type { BatiScoreInput } from "./scoring";
import { simulateBati } from "./simulator";

function fixture(): BatiScoreInput {
  const controls = sourceMethodology.controls.map((control) => ({ ...control }));
  return {
    assessment: {
      id: "assessment-1",
      sector: "Enterprise",
      methodology_version_id: sourceMethodology.version.id,
      reference_date: "2026-12-01",
    },
    controls,
    evaluations: controls.map((control) => ({
      control_id: control.id,
      applicability: "Yes",
      score: 2,
      test_result: "Pass",
      finding_severity: "None",
      evidence_id: `evidence-${control.id}`,
    })),
    evidence: controls.map((control) => ({
      id: `evidence-${control.id}`,
      evidence_score: 2,
      review_date: "2026-12-01",
    })),
    oasInputs: [
      {
        component: "monitoring",
        score: 75,
        justification: "Current monitoring controls are operating.",
        set_by: "test",
      },
      {
        component: "incident",
        score: 75,
        justification: "Incident management process is established.",
        set_by: "test",
      },
      {
        component: "remediation",
        score: 75,
        justification: "Remediation activities are tracked.",
        set_by: "test",
      },
      {
        component: "management",
        score: 75,
        justification: "Management oversight is documented.",
        set_by: "test",
      },
    ],
    incidents: [],
    testingReliability: 0.8,
    asOf: "2026-12-01",
  };
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value as unknown as Record<string, unknown>).forEach((child) =>
      deepFreeze(child),
    );
  }
  return value;
}

describe("BATI remediation simulator", () => {
  it("works with frozen source records, proving it does not mutate the supplied assessment data", () => {
    const source = deepFreeze(fixture());
    const result = simulateBati(source, [
      { controlId: source.controls[0]!.id, controlScore: 4, evidenceScore: 4 },
    ]);
    expect(result.after.final).toBeGreaterThan(result.before.final);
    expect(Object.isFrozen(source.evaluations)).toBe(true);
    expect(Object.isFrozen(source.evidence)).toBe(true);
  });
  it("computes projections on copies and never mutates any source input", () => {
    const source = fixture();
    const before = JSON.stringify(source);
    const selected = source.controls.slice(0, 3).map((control) => ({
      controlId: control.id,
      controlScore: 4,
      evidenceScore: 4,
    }));

    const result = simulateBati(source, selected);

    expect(result.after.final).toBeGreaterThan(result.before.final);
    expect(result.inputsChanged).toBe(3);
    expect(JSON.stringify(source)).toBe(before);
    expect(result.scoreUplift).toBeCloseTo(result.after.final - result.before.final, 2);
  });

  it("does not change the stored inputs even when an unlinked evidence score is projected", () => {
    const source = fixture();
    source.evaluations[0]!.evidence_id = null;
    const before = JSON.stringify(source);
    simulateBati(source, [
      { controlId: source.controls[0]!.id, controlScore: 4, evidenceScore: 4 },
    ]);
    expect(JSON.stringify(source)).toBe(before);
  });

  it("rejects duplicate control projections and out-of-range scores", () => {
    const source = fixture();
    const controlId = source.controls[0]!.id;
    expect(() =>
      simulateBati(source, [
        { controlId, controlScore: 3, evidenceScore: 3 },
        { controlId, controlScore: 4, evidenceScore: 4 },
      ]),
    ).toThrow(/more than once/);
    expect(() => simulateBati(source, [{ controlId, controlScore: 5, evidenceScore: 4 }])).toThrow(
      /0 to 4/,
    );
  });
});
