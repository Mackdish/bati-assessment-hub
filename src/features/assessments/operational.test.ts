import { describe, it, expect } from "vitest";
import { deriveOperationalOas, buildControlLinkage } from "./operational";

describe("BATI operational register derivations", () => {
  it("derives monitoring from model monitoring status with visible counts", () => {
    const result = deriveOperationalOas({
      models: [
        { id: "m1", monitoring_status: "Effective" },
        { id: "m2", monitoring_status: "Partial" },
        { id: "m3", monitoring_status: "Not Monitored" },
        { id: "m4", monitoring_status: "Not Applicable" },
      ],
      incidents: [],
      remediations: [],
    });
    expect(result.monitoring.score).toBe(50);
    expect(result.monitoring.derivation).toMatchObject({
      eligible: 3,
      successful: 1,
      excluded: 1,
      breakdown: { effective: 1, partial: 1, not_monitored: 1 },
    });
  });
  it("derives incident performance from on-time closure against target date", () => {
    const result = deriveOperationalOas({
      models: [],
      remediations: [],
      incidents: [
        { id: "i1", status: "Closed", closed_at: "2026-11-01", due_date: "2026-11-02" },
        { id: "i2", status: "Resolved", closed_at: "2026-11-04", due_date: "2026-11-02" },
        { id: "i3", status: "Open", due_date: "2026-11-05" },
      ],
    });
    expect(result.incident.score).toBe(33.33);
    expect(result.incident.derivation).toMatchObject({ eligible: 3, successful: 1 });
  });
  it("requires on-time remediation closure evidence", () => {
    const result = deriveOperationalOas({
      models: [],
      incidents: [],
      remediations: [
        {
          id: "r1",
          status: "Completed",
          closed_at: "2026-11-01",
          due_date: "2026-11-02",
          closure_evidence: "Signed validation report",
        },
        { id: "r2", status: "Completed", closed_at: "2026-11-01", due_date: "2026-11-02" },
        {
          id: "r3",
          status: "Completed",
          closed_at: "2026-11-04",
          due_date: "2026-11-02",
          closure_evidence: "Evidence link",
        },
      ],
    });
    expect(result.remediation.score).toBe(33.33);
  });
  it("returns no suggestion when a register has no eligible records", () => {
    const result = deriveOperationalOas({ models: [], incidents: [], remediations: [] });
    expect(result.monitoring.score).toBeNull();
    expect(result.incident.score).toBeNull();
    expect(result.remediation.score).toBeNull();
  });
  it("computes workbook priority index and flags missing links by control", () => {
    const [row] = buildControlLinkage({
      controls: [
        {
          id: "c1",
          control_id: "AI-GOV-01",
          requirement: "Board oversight",
          service_id: "s1",
          risk_class: "Critical",
          risk_weight: 2,
          applicable_status: "Yes",
        },
      ],
      evaluations: [{ control_id: "c1", applicability: "Yes", score: 2, finding_severity: "High" }],
      links: [
        { control_id: "c1", entity_type: "ai_system", entity_id: "a1" },
        { control_id: "c1", entity_type: "incident", entity_id: "i1" },
      ],
      records: { ai_system: [{ id: "a1", risk_level: "Critical" }], incident: [{ id: "i1" }] },
      sectorMultipliers: { s1: 1.25 },
    });
    expect(row?.priority_index).toBe(14);
    expect(row?.missing).toEqual(["Evidence", "Remediation", "Model"]);
  });
});
