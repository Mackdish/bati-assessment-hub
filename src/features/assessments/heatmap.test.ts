import { describe, expect, it } from "vitest";
import { heatColour, maturityBand, serviceHeatmap } from "./heatmap";

describe("service readiness heatmap", () => {
  const services = [
    { id: "s2", name: "Governance", position: 2 },
    { id: "s1", name: "Regulatory", position: 1 },
  ];
  const controls = [
    { id: "c1", service_id: "s1", applicable_status: "Yes" },
    { id: "c2", service_id: "s1", applicable_status: "Yes" },
    { id: "c3", service_id: "s1", applicable_status: "Yes" },
    { id: "c4", service_id: "s2", applicable_status: "Yes" },
  ];
  const rows = serviceHeatmap({
    services,
    controls,
    evaluations: [
      {
        control_id: "c1",
        applicability: "Yes",
        score: 4,
        finding_severity: "None",
        evidence_id: "e",
      },
      { control_id: "c2", applicability: "Yes", score: 2, finding_severity: "Critical" },
      { control_id: "c3", applicability: "No", score: null },
    ],
    evidence: [{ control_id: "c2" }],
    remediations: [
      { control_id: "c2", status: "Open" },
      { control_id: "c1", status: "Completed" },
    ],
  });

  it("computes readiness as the workbook does, per service in order", () => {
    expect(rows.map((r) => r.service)).toEqual(["Regulatory", "Governance"]);
    expect(rows[0]).toMatchObject({
      readiness: 75,
      applicable: 2,
      assessed: 2,
      critical_findings: 1,
      open_remediation: 1,
      evidence_coverage: 100,
      band: "Managed",
    });
    expect(rows[1]).toMatchObject({ readiness: null, assessed: 0, band: "Not assessed" });
  });

  it("uses the workbook maturity bands and colour scale", () => {
    expect([0, 39.9, 40, 60, 75, 90].map(maturityBand)).toEqual([
      "Initial",
      "Initial",
      "Developing",
      "Controlled",
      "Managed",
      "Advanced",
    ]);
    expect(heatColour(0)).toContain("hsl(0 ");
    expect(heatColour(100)).toContain("hsl(120 ");
    expect(heatColour(null)).toBe("transparent");
  });
});
