import { describe, expect, it } from "vitest";
import { buildFocus, focusKind } from "./focus";

const today = "2026-12-28";
const controls = [
  { id: "c1", methodology_version_id: "m" },
  { id: "c2", methodology_version_id: "m" },
];
function base(extra: Record<string, unknown> = {}) {
  return {
    userId: "me",
    organizations: [{ id: "o1", name: "Cazola" }],
    controls,
    evaluations: [{ assessment_id: "a1", control_id: "c1", applicability: "Yes", score: 3 }],
    assignments: [{ assessment_id: "a1", assessor_id: "me", is_lead: true }],
    scoreRuns: [{ id: "r1", final_score: 71.5, trust_level: "Trusted", computed_at: "2026-11-01" }],
    assessments: [
      {
        id: "a1",
        reference: "BATI-1",
        organization_id: "o1",
        methodology_version_id: "m",
        lifecycle_status: "In Progress",
        end_date: "2026-12-20",
      },
      {
        id: "a0",
        reference: "BATI-0",
        organization_id: "o1",
        methodology_version_id: "m",
        lifecycle_status: "Completed",
        latest_score_run_id: "r1",
      },
    ],
    remediations: [
      {
        organization_id: "o1",
        reference: "REM-001",
        status: "Open",
        due_date: "2026-12-25",
        title: "Fix",
      },
      { organization_id: "o1", reference: "REM-002", status: "Closed", due_date: "2026-12-01" },
    ],
    evidenceRecords: [
      { organization_id: "o1", reference: "EV-001", status: "Requested", due_date: "2027-01-03" },
      {
        organization_id: "o1",
        reference: "EV-002",
        status: "Validated",
        review_date: "2027-06-01",
      },
    ],
    incidents: [
      { organization_id: "o1", reference: "INC-001", status: "Open", risk_level: "Critical" },
    ],
    ...extra,
  };
}

describe("dashboard focus", () => {
  it("picks the view from the user's organisation permissions", () => {
    const d = base();
    expect(
      focusKind(
        { ...d, myOrganizations: [{ id: "o1", isAdmin: true, canUpdate: true }] },
        "client",
      ),
    ).toBe("org-admin");
    expect(
      focusKind(
        { ...d, myOrganizations: [{ id: "o1", isAdmin: false, canUpdate: true }] },
        "client",
      ),
    ).toBe("assessor");
    expect(
      focusKind(
        { ...d, myOrganizations: [{ id: "o1", isAdmin: false, canUpdate: false }] },
        "client",
      ),
    ).toBe("viewer");
    expect(focusKind(d, "admin")).toBe("admin");
  });

  it("shows an assessor their controls left and overdue assessments first", () => {
    const f = buildFocus(base(), "assessor", today);
    expect(f.cards.find((c) => c.label === "Controls left")?.value).toBe(1);
    expect(f.cards.find((c) => c.label === "Past end date")?.value).toBe(1);
    expect(f.items[0]).toMatchObject({
      tone: "overdue",
      target: { to: "controls", assessmentId: "a1" },
    });
    expect(f.items[0]?.title).toContain("1 control left");
  });

  it("gives organisation admins score, overdue actions, evidence and critical incidents", () => {
    const f = buildFocus(
      base({ myOrganizations: [{ id: "o1", isAdmin: true, canUpdate: true }] }),
      "client",
      today,
    );
    expect(f.cards[0]).toMatchObject({ value: "71.50" });
    expect(f.cards[1]).toMatchObject({ value: 1, foot: "1 overdue", alert: true });
    expect(f.cards[2]?.value).toBe(1);
    const titles = f.items.map((i) => i.title);
    expect(titles).toContain("Critical incident INC-001 is open");
    expect(titles).toContain("Remediation REM-001 3 days overdue");
    expect(titles).toContain("Evidence EV-001 requested, due in 6 days");
    expect(titles.some((t) => t.includes("REM-002"))).toBe(false);
  });

  it("keeps viewers read only, with no scores from unfinished assessments", () => {
    const d = base({ myOrganizations: [{ id: "o1", isAdmin: false, canUpdate: false }] });
    d.assessments[0] = { ...d.assessments[0], latest_score_run_id: "r1" } as any;
    d.assessments[1] = { ...d.assessments[1], latest_score_run_id: null } as any;
    const f = buildFocus(d, "client", today);
    expect(f.heading).toMatch(/read only/);
    expect(f.cards[0]?.value).toBe("—");
    expect(f.items.some((i) => i.title.includes("in progress"))).toBe(true);
  });

  it("lists platform work for super administrators", () => {
    const d = base();
    d.assignments = [];
    const f = buildFocus(d, "admin", today);
    expect(f.cards.find((c) => c.label === "No lead assessor")?.value).toBe(1);
    expect(f.items[0]?.title).toBe("BATI-1 · Cazola is past its end date");
  });
});
