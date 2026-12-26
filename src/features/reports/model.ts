// Shapes of formally issued BATI reports (table bati_issued_reports, migration 0019).

export type ReportType = "board_report" | "assessment_report" | "trust_passport";

export const REPORT_TYPES: ReportType[] = ["board_report", "assessment_report", "trust_passport"];

export const REPORT_LABELS: Record<ReportType, string> = {
  board_report: "Board Report",
  assessment_report: "Assessment Report",
  trust_passport: "Trust Passport",
};

export const REPORT_DESCRIPTIONS: Record<ReportType, string> = {
  board_report:
    "Board summary: score composition, attention indicators, the ten services, top 10 priorities, recommended decisions and sign-offs.",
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
    scope_checklist: { element: string; included: boolean | string | null; notes: string }[];
  };
  /** Board Reports issued after migration 0027. */
  board?: BoardInsights;
  /** Added at issue time (migration 0025). Reports issued before that were independent. */
  assurance?: { type: "self" | "independent"; label: string; description: string };
};

export type BoardPriority = {
  rank: number;
  control_id: string;
  control: string;
  risk_class: string;
  score: number;
  evidence_score: number | null;
  linked_ai: { reference: string; title: string; risk_level: string | null }[];
  open_remediation: number;
  incidents: number;
  priority_index: number | string;
};

export type BoardInsights = {
  as_of: string;
  top_priorities: BoardPriority[];
  indicators: {
    critical_findings: number;
    critical_gate_flags: number;
    open_remediation: number;
    applicable_controls: number;
    controls_assessed: number;
    evidence_coverage: number | string;
    overdue_critical: number;
  };
};

/** Board attention indicators with the workbook's interpretation guidance. */
export function boardIndicators(board: BoardInsights) {
  const i = board.indicators;
  return [
    [
      "Critical findings",
      String(i.critical_findings),
      "Review all critical findings and management actions.",
    ],
    [
      "Critical gate flags",
      String(i.critical_gate_flags),
      "Target = 0; any flag should have an explicit owner and resolution.",
    ],
    [
      "Open remediation",
      String(i.open_remediation),
      "Review material overdue and high-priority actions.",
    ],
    [
      "Evidence coverage",
      `${Number(i.evidence_coverage).toFixed(1)}%`,
      "Should normally be 75% or more for high-confidence reporting.",
    ],
    [
      "Controls assessed",
      `${i.controls_assessed} of ${i.applicable_controls}`,
      "Complete the assessment population before formal sign-off.",
    ],
    ["Overdue critical", String(i.overdue_critical), "Target = 0."],
  ] as [string, string, string][];
}

/** The workbook's recommended board decisions, chosen from the frozen result. */
export function boardDecisions(data: Pick<ReportData, "result" | "board">): string[] {
  const r = data.result;
  const gates = Math.max(
    r.gate_controls?.length ?? 0,
    data.board?.indicators.critical_gate_flags ?? 0,
  );
  if (r.final_score === null || r.final_score === undefined || Number.isNaN(Number(r.final_score)))
    return ["Authorise completion of the AI governance assessment and evidence collection."];
  if (gates > 0)
    return [
      "Require immediate management action on critical-control gate failures.",
      "Require a time-bound remediation plan and validation evidence.",
      "Review whether interim risk treatment is adequate.",
    ];
  if (Number(r.trust_gap) > 15)
    return [
      "Prioritise evidence remediation because the Trust Gap is material.",
      "Require management to demonstrate operating effectiveness for key controls.",
      "Review assurance coverage at the next governance committee meeting.",
    ];
  return [
    "Note the BATI assessment result.",
    "Approve continued remediation and monitoring of material findings.",
    "Require periodic management reporting on BATI movement and critical controls.",
  ];
}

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
