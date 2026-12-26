import { effectiveRiskWeight } from "./scoring";
export type OasComponentKey = "monitoring" | "incident" | "remediation" | "management";
export type RegisterRow = {
  id: string;
  reference?: string | null;
  title?: string | null;
  status?: string | null;
  risk_level?: string | null;
  due_date?: string | null;
  closed_at?: string | null;
  closure_evidence?: string | null;
  containment_deadline?: string | null;
  ai_system_id?: string | null;
  control_id?: string | null;
  assessment_id?: string | null;
  monitoring_status?: string | null;
};
export type OasSuggestion = {
  score: number | null;
  derivation: {
    method: string;
    eligible: number;
    successful: number;
    excluded?: number;
    breakdown?: Record<string, number>;
    records?: string[];
  };
};
const round = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const closed = (status: string | null | undefined) =>
  ["closed", "resolved", "completed"].includes((status ?? "").toLowerCase());

export function deriveOperationalOas(input: {
  models: RegisterRow[];
  incidents: RegisterRow[];
  remediations: RegisterRow[];
}): Record<"monitoring" | "incident" | "remediation", OasSuggestion> {
  const models = input.models.filter(
    (m) => (m.monitoring_status ?? "").toLowerCase() !== "not applicable",
  );
  const monitoringBreakdown: {
    effective: number;
    partial: number;
    not_monitored: number;
    overdue: number;
    unassessed: number;
  } = { effective: 0, partial: 0, not_monitored: 0, overdue: 0, unassessed: 0 };
  let monitoringPoints = 0;
  for (const model of models) {
    const status = (model.monitoring_status ?? "").toLowerCase();
    if (status === "effective") {
      monitoringBreakdown.effective++;
      monitoringPoints += 100;
    } else if (status === "partial") {
      monitoringBreakdown.partial++;
      monitoringPoints += 50;
    } else if (status === "overdue") {
      monitoringBreakdown.overdue++;
    } else if (status === "not monitored") {
      monitoringBreakdown.not_monitored++;
    } else monitoringBreakdown.unassessed++;
  }
  const incidents = input.incidents;
  const onTimeIncidents = incidents.filter(
    (i) => closed(i.status) && !!i.closed_at && !!i.due_date && i.closed_at <= i.due_date,
  );
  const remediation = input.remediations;
  const successfulRemediations = remediation.filter(
    (r) =>
      closed(r.status) &&
      !!r.closed_at &&
      !!r.due_date &&
      r.closed_at <= r.due_date &&
      !!r.closure_evidence?.trim(),
  );
  return {
    monitoring: {
      score: models.length ? round(monitoringPoints / models.length) : null,
      derivation: {
        method:
          "Effective model monitoring = 100; Partial = 50; Not Monitored, Overdue and unassessed = 0; Not Applicable is excluded.",
        eligible: models.length,
        successful: monitoringBreakdown.effective,
        excluded: input.models.length - models.length,
        breakdown: monitoringBreakdown,
        records: models.map((m) => m.reference ?? m.id),
      },
    },
    incident: {
      score: incidents.length ? round((onTimeIncidents.length / incidents.length) * 100) : null,
      derivation: {
        method:
          "On-time resolved/closed incidents with a recorded closure date on or before the target resolution date, divided by all incidents.",
        eligible: incidents.length,
        successful: onTimeIncidents.length,
        breakdown: { open_or_late: incidents.length - onTimeIncidents.length },
        records: incidents.map((i) => i.reference ?? i.id),
      },
    },
    remediation: {
      score: remediation.length
        ? round((successfulRemediations.length / remediation.length) * 100)
        : null,
      derivation: {
        method:
          "Completed actions closed on or before their due date with closure evidence, divided by all remediation actions.",
        eligible: remediation.length,
        successful: successfulRemediations.length,
        breakdown: {
          open_late_or_missing_closure_evidence: remediation.length - successfulRemediations.length,
        },
        records: remediation.map((r) => r.reference ?? r.id),
      },
    },
  };
}

export type LinkEntity = RegisterRow & {
  entity_type: "evidence" | "remediation" | "ai_system" | "model" | "incident";
};
export type LinkageRow = {
  control_id: string;
  control_name: string;
  applicable: boolean;
  control_score: number | null;
  risk_class: string;
  risk_weight: number;
  sector_multiplier: number;
  finding_severity: string | null;
  ai_systems: LinkEntity[];
  models: LinkEntity[];
  incidents: LinkEntity[];
  evidence: LinkEntity[];
  remediations: LinkEntity[];
  missing: string[];
  priority_index: number;
};
const severityWeight = (severity: string | null | undefined) =>
  severity === "Critical" ? 4 : severity === "High" ? 2 : severity === "Medium" ? 1 : 0;
const aiRiskWeight = (risk: string | null | undefined) =>
  risk === "Critical" || risk === "Tier 4 - Critical"
    ? 4
    : risk === "High" || risk === "Tier 3 - High"
      ? 3
      : risk === "Moderate" || risk === "Medium" || risk === "Tier 2 - Moderate"
        ? 2
        : risk === "Low" || risk === "Tier 1 - Low"
          ? 1
          : 0;
export function buildControlLinkage(input: {
  controls: any[];
  evaluations: any[];
  links: any[];
  records: Record<string, RegisterRow[]>;
  sectorMultipliers: Record<string, number>;
}): LinkageRow[] {
  const evals = new Map(input.evaluations.map((e) => [e.control_id, e]));
  return input.controls.map((control) => {
    const evaluation = evals.get(control.id);
    const applicable = (evaluation?.applicability ?? control.applicable_status) === "Yes";
    const controlScore = evaluation?.score ?? null;
    const related = input.links.filter((link) => link.control_id === control.id);
    const grouped = (type: string) =>
      related
        .filter((link) => link.entity_type === type)
        .map((link) => input.records[type]?.find((r) => r.id === link.entity_id))
        .filter(Boolean) as LinkEntity[];
    const unique = (items: LinkEntity[]) =>
      Array.from(new Map(items.map((item) => [item.id, item])).values());
    const evidence = unique([
      ...grouped("evidence"),
      ...((input.records["evidence"] ?? []).filter(
        (r) => r.control_id === control.id,
      ) as LinkEntity[]),
    ]);
    const remediations = unique([
      ...grouped("remediation"),
      ...((input.records["remediation"] ?? []).filter(
        (r) => r.control_id === control.id,
      ) as LinkEntity[]),
    ]);
    const directAi = grouped("ai_system");
    const directModels = grouped("model");
    const directIncidents = grouped("incident");
    const relatedAiIds = new Set([
      ...directAi.map((r) => r.id),
      ...(directModels.map((r) => r.ai_system_id).filter(Boolean) as string[]),
      ...(directIncidents.map((r) => r.ai_system_id).filter(Boolean) as string[]),
    ]);
    const aiSystems = unique([
      ...directAi,
      ...((input.records["ai_system"] ?? []).filter((r) => relatedAiIds.has(r.id)) as LinkEntity[]),
    ]);
    const models = unique([
      ...directModels,
      ...((input.records["model"] ?? []).filter(
        (r) => !!r.ai_system_id && relatedAiIds.has(r.ai_system_id),
      ) as LinkEntity[]),
    ]);
    const incidents = unique([
      ...directIncidents,
      ...((input.records["incident"] ?? []).filter(
        (r) => !!r.ai_system_id && relatedAiIds.has(r.ai_system_id),
      ) as LinkEntity[]),
    ]);
    const missing: string[] = [];
    if (applicable && !evidence.length) missing.push("Evidence");
    if (
      ((evaluation?.finding_severity && evaluation.finding_severity !== "None") ||
        (controlScore !== null && controlScore < 4)) &&
      !remediations.length
    )
      missing.push("Remediation");
    if (!aiSystems.length) missing.push("AI system");
    if (!models.length) missing.push("Model");
    if (!incidents.length) missing.push("Incident");
    const aiRisk = aiSystems.reduce((max, item) => Math.max(max, aiRiskWeight(item.risk_level)), 0);
    const service = control.service_id;
    const multiplier = input.sectorMultipliers[service] ?? 1;
    const weight = effectiveRiskWeight(
      { risk_class: control.risk_class, risk_weight: Number(control.risk_weight ?? 1) },
      (evaluation as any)?.risk_class,
    );
    const priority =
      !applicable || controlScore === null
        ? 0
        : (4 - controlScore) * weight * multiplier +
          severityWeight(evaluation?.finding_severity) +
          aiRisk * 1.5 +
          incidents.length;
    return {
      control_id: control.control_id,
      control_name: control.requirement ?? control.control_id,
      applicable,
      control_score: controlScore,
      risk_class: (evaluation as any)?.risk_class || control.risk_class,
      risk_weight: weight,
      sector_multiplier: multiplier,
      finding_severity: evaluation?.finding_severity ?? null,
      ai_systems: aiSystems,
      models,
      incidents,
      evidence,
      remediations,
      missing,
      priority_index: round(priority),
    };
  });
}
