import { describe, expect, it } from "vitest";
import { addDays, newAssessmentDates, planStart, prefillForOrganisation } from "./new-assessment";

describe("new assessment set-up", () => {
  it("starts today, runs 30 days and uses this year as the period", () => {
    expect(newAssessmentDates("2026-12-30")).toEqual({
      period: "2026",
      reference_date: "2026-12-30",
      start_date: "2026-12-30",
      end_date: "2027-01-29",
    });
    expect(addDays("2027-02-27", 2)).toBe("2027-03-01");
  });

  it("fills sector, team, scope and type from the organisation and its latest assessment", () => {
    const p = prefillForOrganisation(
      "o1",
      [{ id: "o1", sector: "Banking" }],
      [
        {
          id: "a1",
          organization_id: "o1",
          reference: "BATI-2025-OLD",
          lifecycle_status: "Completed",
          scope: "Old scope",
          created_at: "2025-01-01",
          assessment_team: { assessment_lead: "Old Lead" },
        },
        {
          id: "a2",
          organization_id: "o1",
          reference: "BATI-2026-NEW",
          lifecycle_status: "Draft",
          scope: "  Digital lending and chat assistant ",
          created_at: "2026-06-01",
          assessment_team: { assessment_lead: "Sant Czola", ciso: "J. Doe", bogus: "x" },
          scope_checklist: [{ element: "AI Models", included: "Partial", notes: "pilot" }],
        },
        {
          id: "a3",
          organization_id: "o2",
          reference: "BATI-OTHER",
          lifecycle_status: "Completed",
          created_at: "2026-09-01",
        },
      ],
    );
    expect(p.source).toBe("BATI-2026-NEW");
    expect(p.values.sector).toBe("Banking");
    expect(p.values.scope).toBe("Digital lending and chat assistant");
    expect(p.values.assessment_team).toEqual({ assessment_lead: "Sant Czola", ciso: "J. Doe" });
    expect(p.values.scope_checklist?.find((i) => i.element === "AI Models")).toMatchObject({
      included: "Partial",
      notes: "pilot",
    });
    expect(p.values.assessment_type).toBe("Periodic");
    expect(p.filled).toEqual([
      "sector",
      "assessment team names",
      "scope",
      "scope checklist",
      "assessment type (Periodic)",
    ]);
  });

  it("fills nothing for a new organisation without a known sector", () => {
    expect(prefillForOrganisation("o9", [{ id: "o9", sector: null }], [])).toEqual({
      values: {},
      filled: [],
      source: null,
    });
  });

  it("starts with the chosen lead, or the creator when they can score", () => {
    expect(
      planStart({ lead_id: "u2", additional_assessors: ["u2", "u3"] }, "u1", ["u1", "u2"]),
    ).toEqual({
      ok: true,
      selfLead: false,
      values: { lifecycle_status: "In Progress", lead_id: "u2", additional_assessors: ["u3"] },
    });
    expect(planStart({ lead_id: "", additional_assessors: [] }, "u1", ["u1"])).toMatchObject({
      ok: true,
      selfLead: true,
      values: { lead_id: "u1" },
    });
    const refused = planStart({ lead_id: "", additional_assessors: [] }, "u1", ["u2"]);
    expect(refused.ok).toBe(false);
  });
});
