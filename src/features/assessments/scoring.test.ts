import { describe, it, expect } from "vitest";
import { sourceMethodology } from "./model";
import { computeBati, type BatiScoreInput } from "./scoring";

const asOf = "2026-11-30";
function referenceFixture(): BatiScoreInput {
  const controls = sourceMethodology.controls.map((c) => ({ ...c }));
  const evaluations = controls.map((c, i) => ({
    control_id: c.id,
    applicability: "Yes",
    score: 2 + (i % 3),
    test_result: "Pass",
    finding_severity: "None",
    due_date: "2026-12-31",
    evidence_id: `evidence-${i}`,
  }));
  const evidence = controls.map((c, i) => ({
    id: `evidence-${i}`,
    evidence_score: i % 5,
    review_date: asOf,
  }));
  const oasInputs = [
    {
      component: "monitoring" as const,
      score: 80,
      justification: "Monitoring logs and control-room records reviewed.",
      set_by: "assessor-1",
    },
    {
      component: "incident" as const,
      score: 70,
      justification: "Incident response performance reviewed.",
      set_by: "assessor-1",
    },
    {
      component: "remediation" as const,
      score: 60,
      justification: "Open and closed remediation actions reviewed.",
      set_by: "assessor-1",
    },
    {
      component: "management" as const,
      score: 90,
      justification: "Management oversight evidence reviewed.",
      set_by: "assessor-1",
    },
  ];
  return {
    assessment: { id: "assessment-1", sector: "Enterprise", reference_date: asOf },
    controls,
    evaluations,
    evidence,
    oasInputs,
    incidents: [],
    testingReliability: 0.8,
    asOf,
  };
}
describe("BATI v1.2 scoring engine", () => {
  it("reproduces the fixed 120-control formula regression fixture", () => {
    const result = computeBati(referenceFixture());
    expect(result).not.toBeNull();
    expect(result).toMatchObject({
      ces: 73.62,
      eas: 48.62,
      oas: 74.5,
      raw: 68.71,
      final: 68.71,
      gateCap: 100,
      gateReason: null,
      trustLevel: "Controlled",
      confidence: 73,
      confidenceLevel: "Moderate",
      trustGap: 25,
      completeness: { applicable: 120, scored: 120, percent: 100 },
    });
    expect(result!.services.map((s) => s.combined)).toEqual([
      60, 61.96, 60, 61.83, 63.17, 60.71, 61.83, 60.17, 59.67, 63.75,
    ]);
    expect(result!.dimensions.map((d) => d.combined)).toEqual([62.79, 60, 61.29, 62.5, 59.92]);
  });
  it("returns null rather than zero before any control has been scored", () => {
    const fixture = referenceFixture();
    fixture.evaluations = fixture.evaluations.map((e) => ({ ...e, score: null }));
    expect(computeBati(fixture)).toBeNull();
  });
  it("does not score until all four justified OAS components are supplied", () => {
    const fixture = referenceFixture();
    fixture.oasInputs = fixture.oasInputs.slice(0, 3);
    expect(computeBati(fixture)).toBeNull();
  });
  it("caps the final score at 59 for a critical zero or failed test", () => {
    const fixture = referenceFixture();
    const critical = fixture.controls.find((c) => c.critical)!;
    fixture.evaluations = fixture.evaluations.map((e) =>
      e.control_id === critical.id ? { ...e, score: 0 } : e,
    );
    const result = computeBati(fixture)!;
    expect(result.gateCap).toBe(59);
    expect(result.final).toBe(59);
    expect(result.gateControls).toContain(critical.control_id);
  });
  it("caps the final score at 69 when two critical controls score 1", () => {
    const fixture = referenceFixture();
    const critical = fixture.controls
      .filter((c) => c.critical)
      .slice(0, 2)
      .map((c) => c.id);
    fixture.evaluations = fixture.evaluations.map((e) =>
      critical.includes(e.control_id) ? { ...e, score: 1 } : e,
    );
    const result = computeBati(fixture)!;
    expect(result.gateCap).toBe(69);
    expect(result.gateControls).toHaveLength(2);
  });
  it("caps BATI at 59 for a critical incident open beyond its approved containment deadline", () => {
    const fixture = referenceFixture();
    fixture.incidents = [
      {
        id: "incident-1",
        reference: "INC-1",
        risk_level: "Critical",
        status: "Investigating",
        containment_deadline: "2026-11-29",
        control_ids: [fixture.controls[0]!.id],
      },
    ];
    const result = computeBati(fixture)!;
    expect(result.gateCap).toBe(59);
    expect(result.criticalIncidentGate).toEqual({
      triggered: true,
      incidents: ["INC-1"],
      missingDeadline: [],
    });
    expect(result.gateControls).toContain(fixture.controls[0]!.control_id);
    expect(result.blockers.some((item) => item.includes("INC-1"))).toBe(true);
  });
  it("does not trigger the critical incident gate before the deadline or after closure", () => {
    const fixture = referenceFixture();
    fixture.incidents = [
      {
        id: "incident-1",
        risk_level: "Critical",
        status: "Investigating",
        containment_deadline: "2026-12-01",
      },
      {
        id: "incident-2",
        risk_level: "Critical",
        status: "Closed",
        containment_deadline: "2026-11-01",
      },
    ];
    expect(computeBati(fixture)!.criticalIncidentGate.triggered).toBe(false);
  });
  it("flags an open critical incident with no approved containment deadline", () => {
    const fixture = referenceFixture();
    fixture.incidents = [
      {
        id: "incident-missing-deadline",
        reference: "INC-MISSING",
        risk_level: "Critical",
        status: "Open",
        containment_deadline: null,
      },
    ];
    const result = computeBati(fixture)!;
    expect(result.gateCap).toBe(100);
    expect(result.criticalIncidentGate.missingDeadline).toEqual(["INC-MISSING"]);
    expect(result.blockers.some((item) => item.includes("INC-MISSING"))).toBe(true);
  });
  it("uses the assessment reference date to identify overdue critical controls", () => {
    const fixture = referenceFixture();
    const critical = fixture.controls.find((c) => c.critical)!;
    fixture.evaluations = fixture.evaluations.map((e) =>
      e.control_id === critical.id ? { ...e, due_date: "2026-11-29" } : e,
    );
    const result = computeBati(fixture)!;
    expect(result.gateCap).toBe(59);
    expect(result.gateReason).toContain("overdue");
  });

  it("uses evidence linked to a control when the evaluation has none selected", () => {
    const input = referenceFixture();
    const withoutLink = {
      ...input,
      evaluations: input.evaluations.map((e) => ({ ...e, evidence_id: null })),
      evidence: [],
    };
    const linkedByControl = {
      ...withoutLink,
      evidence: input.controls.map((c, i) => ({
        id: `control-linked-${i}`,
        evidence_score: 3,
        review_date: asOf,
        control_id: c.id,
      })),
    };
    expect(computeBati(withoutLink)!.eas).toBe(0);
    expect(computeBati(linkedByControl)!.eas).toBeGreaterThan(0);
  });

  it("prefers the evidence chosen on the evaluation over a control-linked record", () => {
    const input = referenceFixture();
    const baseline = computeBati(input)!;
    const withExtra = {
      ...input,
      evidence: [
        ...input.evidence,
        ...input.controls.map((c, i) => ({
          id: `control-linked-${i}`,
          evidence_score: 4,
          review_date: asOf,
          control_id: c.id,
        })),
      ],
    };
    expect(computeBati(withExtra)!.eas).toBe(baseline.eas);
  });
});
