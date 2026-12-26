import { sourceMethodology } from "./model";

export type ScoreEvaluation = {
  control_id: string;
  applicability: string;
  score: number | null;
  test_result: string | null;
  finding_severity: string | null;
  due_date?: string | null;
  evidence_id?: string | null;
  /** The assessment's risk class for this control (workbook Control Engine); null = methodology's. */
  risk_class?: string | null;
};
export type ScoreEvidence = {
  id: string;
  evidence_score: number | null;
  review_date: string | null;
  /** Control the record is linked to directly (register link), if any. */
  control_id?: string | null;
};
export type ScoreIncident = {
  id: string;
  reference?: string | null;
  risk_level: string | null;
  status: string | null;
  containment_deadline: string | null;
  control_ids?: string[];
};
export type OasInput = {
  component: "monitoring" | "incident" | "remediation" | "management";
  score: number;
  justification: string;
  set_by: string;
};
export type BatiScoreInput = {
  assessment: {
    id: string;
    sector: string;
    methodology_version_id?: string | null;
    reference_date?: string | null;
    end_date?: string | null;
  };
  controls: Array<{
    id: string;
    control_id: string;
    service_id: string;
    risk_class: string;
    risk_weight: number;
    critical: boolean;
    applicable_status: string;
  }>;
  evaluations: ScoreEvaluation[];
  evidence: ScoreEvidence[];
  oasInputs: OasInput[];
  incidents?: ScoreIncident[];
  testingReliability?: number | null;
  asOf: string;
};
export type BatiScore = {
  ces: number;
  eas: number;
  oas: number;
  raw: number;
  final: number;
  gateCap: number;
  gateReason: string | null;
  gateControls: string[];
  trustLevel: string;
  confidence: number;
  confidenceLevel: string;
  trustGap: number;
  completeness: { applicable: number; scored: number; percent: number };
  services: Array<{
    code: string;
    name: string;
    weight: number;
    ces: number;
    eas: number;
    combined: number;
  }>;
  dimensions: Array<{ name: string; weight: number; ces: number; eas: number; combined: number }>;
  blockers: string[];
  criticalIncidentGate: { triggered: boolean; incidents: string[]; missingDeadline: string[] };
};

const SERVICE_WEIGHTS: Record<string, number> = {
  "AI-REG": 0.12,
  "AI-GOV": 0.12,
  "AI-MRM": 0.14,
  RAI: 0.12,
  "AI-CYB": 0.12,
  GEN: 0.08,
  AGT: 0.1,
  VEND: 0.08,
  INC: 0.06,
  CMD: 0.06,
};
const DIMENSIONS = [
  { name: "Governance & Accountability", weight: 0.2, codes: ["AI-GOV", "CMD"] },
  { name: "AI Risk & Regulatory Compliance", weight: 0.26, codes: ["AI-REG", "AI-MRM"] },
  { name: "Responsible & Ethical AI", weight: 0.18, codes: ["RAI", "GEN"] },
  { name: "AI Security & Resilience", weight: 0.22, codes: ["AI-CYB", "AGT"] },
  { name: "Assurance & Operational Control", weight: 0.14, codes: ["VEND", "INC"] },
] as const;
const SECTOR_MULTIPLIERS: Record<string, Record<string, number>> = {
  Banking: {
    "AI-REG": 1.25,
    "AI-GOV": 1.15,
    "AI-MRM": 1.35,
    RAI: 1.25,
    "AI-CYB": 1.25,
    GEN: 1.1,
    AGT: 1.2,
    VEND: 1.2,
    INC: 1.15,
    CMD: 1.1,
  },
  PSP: {
    "AI-REG": 1.3,
    "AI-GOV": 1.15,
    "AI-MRM": 1.2,
    RAI: 1.25,
    "AI-CYB": 1.35,
    GEN: 1.1,
    AGT: 1.25,
    VEND: 1.3,
    INC: 1.2,
    CMD: 1.15,
  },
  "DCP / Digital Lending": {
    "AI-REG": 1.3,
    "AI-GOV": 1.15,
    "AI-MRM": 1.4,
    RAI: 1.4,
    "AI-CYB": 1.25,
    GEN: 1.1,
    AGT: 1.15,
    VEND: 1.2,
    INC: 1.25,
    CMD: 1.15,
  },
  MFI: {
    "AI-REG": 1.2,
    "AI-GOV": 1.1,
    "AI-MRM": 1.25,
    RAI: 1.3,
    "AI-CYB": 1.2,
    GEN: 1.05,
    AGT: 1.1,
    VEND: 1.15,
    INC: 1.15,
    CMD: 1.1,
  },
  InsurTech: {
    "AI-REG": 1.2,
    "AI-GOV": 1.15,
    "AI-MRM": 1.35,
    RAI: 1.35,
    "AI-CYB": 1.25,
    GEN: 1.1,
    AGT: 1.15,
    VEND: 1.2,
    INC: 1.2,
    CMD: 1.1,
  },
  FinTech: {
    "AI-REG": 1.15,
    "AI-GOV": 1.1,
    "AI-MRM": 1.2,
    RAI: 1.2,
    "AI-CYB": 1.25,
    GEN: 1.1,
    AGT: 1.15,
    VEND: 1.2,
    INC: 1.15,
    CMD: 1.1,
  },
  Enterprise: {
    "AI-REG": 1,
    "AI-GOV": 1,
    "AI-MRM": 1,
    RAI: 1,
    "AI-CYB": 1,
    GEN: 1,
    AGT: 1,
    VEND: 1,
    INC: 1,
    CMD: 1,
  },
};
export function sectorMultiplierFor(sector: string, serviceCode: string) {
  return SECTOR_MULTIPLIERS[sector]?.[serviceCode] ?? 1;
}
const RISK_WEIGHTS: Record<string, number> = { Critical: 2, High: 1.5, Standard: 1, Low: 0.75 };
const riskWeight = (risk: string, configured: number) => configured || (RISK_WEIGHTS[risk] ?? 1);
/** Weight from the assessment's risk class when one was chosen, else the methodology's. */
export const effectiveRiskWeight = (
  control: { risk_class: string; risk_weight: number },
  evaluationClass?: string | null,
) =>
  evaluationClass && RISK_WEIGHTS[evaluationClass] !== undefined
    ? RISK_WEIGHTS[evaluationClass]!
    : riskWeight(control.risk_class, control.risk_weight);
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const confidenceBand = (n: number) =>
  n >= 90 ? "Very High" : n >= 75 ? "High" : n >= 60 ? "Moderate" : n >= 40 ? "Limited" : "Low";
const trustBand = (n: number) =>
  n >= 90
    ? "Advanced"
    : n >= 75
      ? "Managed"
      : n >= 60
        ? "Controlled"
        : n >= 40
          ? "Developing"
          : "Nascent";

export function computeBati(input: BatiScoreInput): BatiScore | null {
  const { assessment, controls, evaluations, evidence, asOf } = input;
  if (
    assessment.methodology_version_id &&
    assessment.methodology_version_id !== sourceMethodology.version.id
  )
    throw new Error("No BATI scoring engine is registered for this methodology version");
  const evaluationByControl = new Map(evaluations.map((e) => [e.control_id, e]));
  const evidenceById = new Map(evidence.map((e) => [e.id, e]));
  // Evidence chosen on the evaluation wins. Otherwise use the strongest record linked to the
  // control directly, so the score agrees with the release gate's evidence-coverage check.
  const bestByControl = new Map<string, ScoreEvidence>();
  for (const e of evidence) {
    if (!e.control_id || e.evidence_score == null) continue;
    const current = bestByControl.get(e.control_id);
    if (
      !current ||
      (current.evidence_score ?? -1) < e.evidence_score ||
      (current.evidence_score === e.evidence_score &&
        (e.review_date ?? "") > (current.review_date ?? ""))
    )
      bestByControl.set(e.control_id, e);
  }
  const evidenceFor = (controlId: string): ScoreEvidence | null =>
    evidenceById.get(evaluationByControl.get(controlId)?.evidence_id ?? "") ??
    bestByControl.get(controlId) ??
    null;
  const sector = SECTOR_MULTIPLIERS[assessment.sector];
  if (!sector) throw new Error(`Unsupported BATI sector: ${assessment.sector}`);
  const applicable = controls.filter(
    (c) => (evaluationByControl.get(c.id)?.applicability ?? c.applicable_status) === "Yes",
  );
  const scored = applicable.filter(
    (c) =>
      evaluationByControl.get(c.id)?.score !== null &&
      evaluationByControl.get(c.id)?.score !== undefined,
  );
  if (scored.length === 0) return null;

  const contribution = (control: (typeof controls)[number], score: number | null) => {
    const service = sourceMethodology.services.find((s) => s.id === control.service_id);
    const multiplier = service ? (sector[service.code] ?? 1) : 1;
    const weight =
      effectiveRiskWeight(control, evaluationByControl.get(control.id)?.risk_class) * multiplier;
    return {
      weight,
      points: score === null ? 0 : (score / 4) * weight,
      serviceCode: service?.code ?? "",
    };
  };
  const calc = (subset: typeof controls) => {
    const denom = subset.reduce(
      (sum, c) => sum + contribution(c, evaluationByControl.get(c.id)?.score ?? null).weight,
      0,
    );
    const num = subset.reduce(
      (sum, c) => sum + contribution(c, evaluationByControl.get(c.id)?.score ?? null).points,
      0,
    );
    return denom ? round((100 * num) / denom) : 0;
  };
  const ces = calc(applicable);
  const withEvidence = applicable.map((c) => ({
    control: c,
    evidence: evidenceFor(c.id),
  }));
  const easNumerator = withEvidence.reduce((sum, x) => {
    const score = x.evidence?.evidence_score;
    return sum + (score == null ? 0 : contribution(x.control, score).points);
  }, 0);
  const eas = round(
    (100 * easNumerator) /
      (applicable.reduce((sum, c) => sum + contribution(c, null).weight, 0) || 1),
  );
  const components = new Map(input.oasInputs.map((x) => [x.component, x]));
  const oasWeights = {
    monitoring: 0.3,
    incident: 0.25,
    remediation: 0.25,
    management: 0.2,
  } as const;
  const required = ["monitoring", "incident", "remediation", "management"] as const;
  if (required.some((key) => !components.has(key))) return null;
  const oas = round(
    required.reduce((sum, key) => sum + components.get(key)!.score * oasWeights[key], 0),
  );

  const gates: string[] = [];
  const reviews: string[] = [];
  const overdue: string[] = [];
  const openCriticalIncidents = (input.incidents ?? []).filter(
    (incident) =>
      incident.risk_level === "Critical" &&
      !["closed", "resolved"].includes((incident.status ?? "").toLowerCase()) &&
      !!incident.containment_deadline &&
      incident.containment_deadline < asOf,
  );
  const criticalIncidentsMissingDeadline = (input.incidents ?? []).filter(
    (incident) =>
      incident.risk_level === "Critical" &&
      !["closed", "resolved"].includes((incident.status ?? "").toLowerCase()) &&
      !incident.containment_deadline,
  );
  const controlCodeById = new Map(input.controls.map((c) => [c.id, c.control_id]));
  const incidentGateControls = [
    ...new Set(
      openCriticalIncidents.flatMap((incident) =>
        (incident.control_ids ?? []).map((id) => controlCodeById.get(id) ?? id),
      ),
    ),
  ];
  for (const c of applicable) {
    const e = evaluationByControl.get(c.id);
    if (!c.critical || !e) continue;
    if (e.score === 0 || ["Fail", "Failed"].includes(e.test_result ?? "")) gates.push(c.control_id);
    else if (e.score === 1) reviews.push(c.control_id);
    const due = e.due_date;
    if (due && due < asOf) overdue.push(c.control_id);
  }
  let gateCap = 100,
    gateReason: string | null = null;
  if (gates.length) {
    gateCap = 59;
    gateReason = "At least one critical control scored 0 or failed its required test";
  } else if (reviews.length >= 2) {
    gateCap = 69;
    gateReason = "Two or more critical controls scored 1";
  }
  if (overdue.length) {
    gateCap = Math.min(gateCap, 59);
    gateReason = gateReason
      ? gateReason + "; one or more critical controls are overdue"
      : "One or more critical controls are overdue";
  }
  if (openCriticalIncidents.length) {
    gateCap = Math.min(gateCap, 59);
    gateReason = gateReason
      ? gateReason +
        "; a critical AI incident remains open beyond its approved containment deadline"
      : "A critical AI incident remains open beyond its approved containment deadline";
  }
  const raw = round(0.7 * ces + 0.2 * eas + 0.1 * oas);
  const final = round(Math.min(raw, gateCap));
  const applicableCount = applicable.length;
  const evidenceCount = withEvidence.filter((x) => x.evidence?.evidence_score != null).length;
  const independentlyAssured = withEvidence.filter((x) => x.evidence?.evidence_score === 4).length;
  const fresh = withEvidence.filter((x) => {
    const evidenceScore = x.evidence?.evidence_score,
      review = x.evidence?.review_date;
    return (
      evidenceScore != null &&
      evidenceScore > 0 &&
      review != null &&
      review >= new Date(new Date(asOf).getTime() - 365 * 86400000).toISOString().slice(0, 10)
    );
  }).length;
  const reliability = input.testingReliability ?? 0.8;
  const confidence = round(
    0.4 * (applicableCount ? (evidenceCount / applicableCount) * 100 : 0) +
      0.25 * (applicableCount ? (independentlyAssured / applicableCount) * 100 : 0) +
      0.2 * (applicableCount ? (fresh / applicableCount) * 100 : 0) +
      0.15 * reliability * 100,
  );

  const services = sourceMethodology.services.map((s) => {
    const subset = applicable.filter((c) => c.service_id === s.id);
    const serviceCes = calc(subset);
    const serviceEvidenceControls = subset.map((c) => ({
      control: c,
      ev: evidenceFor(c.id),
    }));
    const den = subset.reduce((sum, c) => sum + contribution(c, null).weight, 0);
    const num = serviceEvidenceControls.reduce((sum, x) => {
      const score = x.ev?.evidence_score;
      return sum + (score == null ? 0 : contribution(x.control, score).points);
    }, 0);
    const serviceEas = den ? round((100 * num) / den) : 0;
    return {
      code: s.code,
      name: s.name,
      weight: SERVICE_WEIGHTS[s.code] ?? 0,
      ces: serviceCes,
      eas: serviceEas,
      combined: round(0.7 * serviceCes + 0.2 * serviceEas),
    };
  });
  const dimensions = DIMENSIONS.map((d) => {
    const subset = applicable.filter((c) =>
      d.codes.includes(
        sourceMethodology.services.find((s) => s.id === c.service_id)?.code as never,
      ),
    );
    const dimensionCes = calc(subset);
    const den = subset.reduce((sum, c) => sum + contribution(c, null).weight, 0);
    const num = subset.reduce((sum, c) => {
      const ev = evidenceFor(c.id),
        score = ev?.evidence_score;
      return sum + (score == null ? 0 : contribution(c, score).points);
    }, 0);
    const dimensionEas = den ? round((100 * num) / den) : 0;
    return {
      name: d.name,
      weight: d.weight,
      ces: dimensionCes,
      eas: dimensionEas,
      combined: round(0.7 * dimensionCes + 0.2 * dimensionEas),
    };
  });
  const blockers: string[] = [];
  if (gates.length) blockers.push(`Critical gate failures: ${gates.join(", ")}`);
  if (reviews.length >= 2) blockers.push(`Critical controls scored 1: ${reviews.join(", ")}`);
  if (overdue.length) blockers.push(`Overdue critical controls: ${overdue.join(", ")}`);
  if (openCriticalIncidents.length)
    blockers.push(
      `Critical incidents open beyond approved containment deadline: ${openCriticalIncidents.map((i) => i.reference ?? i.id).join(", ")}`,
    );
  if (criticalIncidentsMissingDeadline.length)
    blockers.push(
      `Critical open incidents missing an approved containment deadline: ${criticalIncidentsMissingDeadline.map((i) => i.reference ?? i.id).join(", ")}`,
    );
  const unscored = applicableCount - scored.length;
  const belowMaxControls = applicable.filter((c) => {
    const score = evaluationByControl.get(c.id)?.score;
    return score !== null && score !== undefined && score < 4;
  }).length;
  const belowMaxEvidence = withEvidence.filter((x) => {
    const score = x.evidence?.evidence_score;
    return score != null && score < 4;
  }).length;
  if (unscored > 0) blockers.push(`${unscored} applicable controls have not been scored`);
  if (applicableCount > evidenceCount)
    blockers.push(`${applicableCount - evidenceCount} applicable controls have no evidence score`);
  if (belowMaxControls > 0)
    blockers.push(
      `${belowMaxControls} scored controls are below the maximum effectiveness score of 4`,
    );
  if (belowMaxEvidence > 0)
    blockers.push(
      `${belowMaxEvidence} evidence records are below the maximum assurance score of 4`,
    );
  if (confidence < 75)
    blockers.push("Assurance confidence is below the 75-point high-confidence threshold");
  const gateControls = [
    ...new Set([
      ...gates,
      ...(reviews.length >= 2 ? reviews : []),
      ...overdue,
      ...incidentGateControls,
    ]),
  ];
  return {
    ces,
    eas,
    oas,
    raw,
    final,
    gateCap,
    gateReason,
    gateControls,
    trustLevel: trustBand(final),
    confidence,
    confidenceLevel: confidenceBand(confidence),
    trustGap: round(ces - eas),
    completeness: {
      applicable: applicableCount,
      scored: scored.length,
      percent: applicableCount ? round((scored.length / applicableCount) * 100) : 0,
    },
    services,
    dimensions,
    blockers,
    criticalIncidentGate: {
      triggered: openCriticalIncidents.length > 0,
      incidents: openCriticalIncidents.map((i) => i.reference ?? i.id),
      missingDeadline: criticalIncidentsMissingDeadline.map((i) => i.reference ?? i.id),
    },
  };
}
