import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildReportPdf } from "./pdf";
import {
  boardDecisions,
  reportFileName,
  verificationUrl,
  type IssuedReport,
  type ReportType,
} from "./model";
import { normaliseVerificationCode } from "./verification";

function report(type: ReportType, overrides: Partial<IssuedReport> = {}): IssuedReport {
  const dims = [
    "Governance & Accountability",
    "AI Risk & Regulatory Compliance",
    "Responsible & Ethical AI",
  ];
  return {
    id: "00000000-0000-4000-8000-000000000001",
    assessment_id: "00000000-0000-4000-8000-000000000002",
    organization_id: "00000000-0000-4000-8000-000000000003",
    report_type: type,
    verification_code: "BATI-6F16-C5D8-24FE-2EBB",
    snapshot_hash: "a".repeat(64),
    report_data_hash: "b".repeat(64),
    issued_at: "2026-12-22T22:50:00Z",
    valid_until: type === "trust_passport" ? "2027-12-22T22:50:00Z" : null,
    status: "ISSUED",
    revoked_at: null,
    revocation_reason: null,
    report_data: {
      report_type: type,
      organization: {
        id: "o",
        name: "Acme Fintech – Nairobi",
        sector: "FinTech",
        country: "Kenya",
      },
      assessment: {
        id: "a",
        reference: "BATI-2026-ACME",
        period: "2026",
        scope: "All ten BATI services.",
        start_date: "2026-12-01",
        end_date: "2027-01-31",
        reference_date: "2026-12-22",
        sector: "FinTech",
      },
      methodology: { id: "m", name: "BATI v1.2 · 2026", source_sha256: "c".repeat(64) },
      result: {
        ces: 82.87,
        eas: 60.95,
        oas: 71,
        raw_score: 77.3,
        final_score: 77.3,
        gate_cap: 100,
        gate_reason: null,
        gate_controls: [],
        trust_level: "Managed",
        confidence: 59.79,
        confidence_level: "Limited",
        trust_gap: 21.92,
        service_scores: Array.from({ length: 10 }, (_, i) => ({
          code: `S${i}`,
          name: `Service ${i}™ ≥ target`,
          weight: 0.1,
          ces: 80 + i,
          eas: 60 + i,
          combined: 70 + i,
        })),
        dimension_scores: dims.map((name, i) => ({
          name,
          weight: 0.2,
          ces: 80,
          eas: 60,
          combined: 70 + i,
        })),
        completeness: { applicable: 113, scored: 113, percent: 100 },
        blockers: ["23 applicable controls have no evidence score"],
        critical_incidents: [],
        reference_date: "2026-12-22",
        sector: "FinTech",
      },
      snapshot_hash: "a".repeat(64),
      signoffs: [
        ["assessor", "Assessor"],
        ["independent_reviewer", "Independent Reviewer"],
        ["management_attestation", "Management Attestation"],
        ["board_committee", "Board/Committee"],
      ].map(([type, role], i) => ({
        step_order: i + 1,
        signoff_type: type!,
        signer_role: role!,
        signer_name: `Signer ${i + 1}`,
        signed_at: "2026-12-22T22:45:00Z",
        attestation_text: "I attest that this result snapshot is accurate.",
      })),
    },
    ...overrides,
  };
}

describe("verification codes", () => {
  it("normalises typed, pasted and linked codes", () => {
    expect(normaliseVerificationCode("BATI-6F16-C5D8-24FE-2EBB")).toBe("BATI-6F16-C5D8-24FE-2EBB");
    expect(normaliseVerificationCode(" bati-6f16-c5d8-24fe-2ebb ")).toBe(
      "BATI-6F16-C5D8-24FE-2EBB",
    );
    expect(normaliseVerificationCode("6F16 C5D8 24FE 2EBB")).toBe("BATI-6F16-C5D8-24FE-2EBB");
    expect(
      normaliseVerificationCode("https://x.example/verify?code=BATI-6F16-C5D8-24FE-2EBB"),
    ).toBe("BATI-6F16-C5D8-24FE-2EBB");
  });
  it("rejects anything that cannot be a code", () => {
    for (const bad of ["", null, "BATI-1234", "BATI-ZZZZ-C5D8-24FE-2EBB", "6F16C5D824FE2EBB00"])
      expect(normaliseVerificationCode(bad)).toBeNull();
  });
  it("builds verification links and file names", () => {
    expect(verificationUrl("https://bati.example/", "BATI-6F16-C5D8-24FE-2EBB")).toBe(
      "https://bati.example/verify?code=BATI-6F16-C5D8-24FE-2EBB",
    );
    expect(reportFileName(report("board_report"))).toBe(
      "BATI-Board-Report-Acme-Fintech-Nairobi-6F16-C5D8-24FE-2EBB.pdf",
    );
  });
});

describe("report PDFs", () => {
  it.each(["board_report", "assessment_report", "trust_passport"] as const)(
    "builds a %s with metadata from the issued copy",
    async (type) => {
      const bytes = await buildReportPdf(report(type), "https://bati.example");
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
      if (type === "trust_passport") expect(doc.getPageCount()).toBe(1);
      expect(doc.getSubject()).toContain("BATI-6F16-C5D8-24FE-2EBB");
      expect(doc.getTitle()).toContain("Acme Fintech");
    },
  );
  it("is deterministic for the same issued report", async () => {
    const a = await buildReportPdf(report("board_report"), "https://bati.example");
    const b = await buildReportPdf(report("board_report"), "https://bati.example");
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });
  it("still renders a revoked report", async () => {
    const bytes = await buildReportPdf(
      report("assessment_report", { status: "REVOKED", revoked_at: "2026-12-23T00:00:00Z" }),
      "https://bati.example",
    );
    expect(bytes.length).toBeGreaterThan(1000);
  });
  it("labels self-assessments and treats older reports as independent", async () => {
    const { assuranceOf } = await import("./model");
    expect(assuranceOf({}).type).toBe("independent");
    const self = report("trust_passport");
    self.report_data.assurance = {
      type: "self",
      label: "Self-assessment",
      description: "Scored by the organisation's own assessors.",
    };
    const bytes = await buildReportPdf(self, "https://bati.example");
    expect(bytes.length).toBeGreaterThan(1000);
    expect(assuranceOf(self.report_data).label).toBe("Self-assessment");
  });
  it("includes the client profile and governance details when recorded", async () => {
    const r = report("assessment_report");
    r.report_data.client_profile = {
      legal_name: "Acme Fintech Limited",
      trading_name: "Acme",
      regulated_entity: true,
      regulators: "Central Bank of Kenya",
      head_office: "Nairobi",
      country: "Kenya",
    };
    r.report_data.governance = {
      assessment_type: "Reassessment",
      prior_assessment_reference: "BATI-2025-OLD",
      prior_bati_score: 70.1,
      assessment_team: { assessment_lead: "Jane Doe", board_chair: "John Roe" },
      scope_checklist: [{ element: "AI Models", included: true, notes: "Credit models" }],
    };
    const base = await buildReportPdf(report("assessment_report"), "https://bati.example");
    const withProfile = await buildReportPdf(r, "https://bati.example");
    expect(withProfile.length).toBeGreaterThan(base.length);
    const doc = await PDFDocument.load(withProfile);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
  });
  it("adds the workbook board sections when board insights are frozen", async () => {
    const r = report("board_report");
    r.report_data.board = {
      as_of: "2026-03-31",
      indicators: {
        critical_findings: 1,
        critical_gate_flags: 0,
        open_remediation: 4,
        applicable_controls: 113,
        controls_assessed: 113,
        evidence_coverage: 79.6,
        overdue_critical: 0,
      },
      top_priorities: [
        {
          rank: 1,
          control_id: "AI-CYB-02",
          control: "Security by design",
          risk_class: "Critical",
          score: 1,
          evidence_score: null,
          linked_ai: [{ reference: "AI-001", title: "Credit scoring", risk_level: "High" }],
          open_remediation: 1,
          incidents: 2,
          priority_index: 14.5,
        },
      ],
    };
    const base = await buildReportPdf(report("board_report"), "https://bati.example");
    const withBoard = await buildReportPdf(r, "https://bati.example");
    expect(withBoard.length).toBeGreaterThan(base.length);
  });

  it("recommends board decisions as the workbook does", () => {
    const data = report("board_report").report_data;
    expect(
      boardDecisions({ ...data, result: { ...data.result, gate_controls: ["AI-REG-01"] } })[0],
    ).toMatch(/gate failures/);
    expect(
      boardDecisions({
        ...data,
        result: { ...data.result, gate_controls: [], trust_gap: 21.9 },
      })[0],
    ).toMatch(/Trust Gap is material/);
    expect(
      boardDecisions({ ...data, result: { ...data.result, gate_controls: [], trust_gap: 5 } })[0],
    ).toMatch(/Note the BATI/);
  });
});
