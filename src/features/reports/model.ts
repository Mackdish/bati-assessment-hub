// Shapes of formally issued BATI reports (table bati_issued_reports, migration 0019).

export type ReportType = "board_report" | "assessment_report" | "trust_passport";

export const REPORT_TYPES: ReportType[] = ["board_report", "assessment_report", "trust_passport"];

export const REPORT_LABELS: Record<ReportType, string> = {
  board_report: "Board Report",
  assessment_report: "Assessment Report",
  trust_passport: "Trust Passport",
};

export const REPORT_DESCRIPTIONS: Record<ReportType, string> = {
  board_report: "Two-page summary for the board: score, trust level, key risks and sign-offs.",
  assessment_report:
    "Full results: every service, dimension, gate, blocker and the attested sign-off chain.",
  trust_passport: "One-page public attestation with a QR code to the verification page.",
};

export type ScorePart = {
  name?: string;
  code?: string;
  weight?: number;
  ces: number;
  eas: number;
  combined: number;
};

export type ReportResult = {
  ces: number;
  eas: number;
  oas: number;
  raw_score: number;
  final_score: number;
  gate_cap: number;
  gate_reason: string | null;
  gate_controls: string[];
  trust_level: string;
  confidence: number;
  confidence_level: string;
  trust_gap: number;
  service_scores: ScorePart[];
  dimension_scores: ScorePart[];
  completeness: { applicable: number; scored: number; percent: number };
  blockers: string[];
  critical_incidents: Record<string, string | number | boolean | null>[];
  reference_date: string;
  sector: string;
};

export type ReportSignoff = {
  step_order: number;
  signoff_type: string;
  signer_role: string;
  signer_name: string;
  signed_at: string;
  attestation_text: string;
};

export type ReportData = {
  report_type: ReportType;
  organization: { id: string; name: string; sector: string; country: string };
  assessment: {
    id: string;
    reference: string;
    period: string;
    scope: string;
    start_date: string | null;
    end_date: string | null;
    reference_date: string;
    sector: string;
  };
  methodology: { id: string; name: string; source_sha256: string };
  result: ReportResult;
  snapshot_hash: string;
  signoffs: ReportSignoff[];
  /** Added at issue time (migration 0026). Absent on earlier reports. */
  client_profile?: {
    legal_name: string;
    trading_name: string;
    regulated_entity: boolean | null;
    regulators: string;
    head_office: string;
    country: string;
  };
  governance?: {
    assessment_type: string;
    prior_assessment_reference: string;
    prior_bati_score: number | string | null;
    assessment_team: Record<string, string>;
    scope_checklist: { element: string; included: boolean | null; notes: string }[];
  };
  /** Added at issue time (migration 0025). Reports issued before that were independent. */
  assurance?: { type: "self" | "independent"; label: string; description: string };
};

export function assuranceOf(data: Pick<ReportData, "assurance">) {
  return (
    data.assurance ?? {
      type: "independent" as const,
      label: "Independent assessment",
      description: "Scored by an independent Backspace AI Trust assessor.",
    }
  );
}

export type IssuedReport = {
  id: string;
  assessment_id: string;
  organization_id: string;
  report_type: ReportType;
  verification_code: string;
  snapshot_hash: string;
  report_data: ReportData;
  report_data_hash: string;
  issued_at: string;
  valid_until: string | null;
  status: "ISSUED" | "REVOKED";
  revoked_at: string | null;
  revocation_reason: string | null;
};

export type VerificationResult = {
  verification_code: string;
  report_type: ReportType;
  status: "VALID" | "EXPIRED" | "REVOKED";
  assurance_type?: "self" | "independent";
  organization_name: string;
  assessment_reference: string;
  assessment_period: string;
  reference_date: string;
  methodology: string;
  final_score: number | string;
  trust_level: string;
  confidence_level: string;
  issued_at: string;
  valid_until: string | null;
  revoked_at: string | null;
  snapshot_hash: string;
  report_data_hash: string;
  signoffs: { signer_role: string; signed_at: string }[];
};

export function verificationUrl(origin: string, code: string) {
  return `${origin.replace(/\/+$/, "")}/verify?code=${encodeURIComponent(code)}`;
}

export function reportFileName(
  report: Pick<IssuedReport, "report_type" | "verification_code" | "report_data">,
) {
  const org = report.report_data.organization.name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return `BATI-${REPORT_LABELS[report.report_type].replace(/\s+/g, "-")}-${org || "Organisation"}-${report.verification_code.replace(/^BATI-/, "")}.pdf`;
}
