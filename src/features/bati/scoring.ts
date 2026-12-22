/**
 * BATI scoring engine: a pure, deterministic port of the calculation layer of
 * the Backspace BATI workbook v1.2 ("BATI Control Engine", "BATI Service
 * Scores", "BATI Evidence QA" and the gate logic on the Executive Dashboard).
 *
 *   BATI_raw   = 0.7·CES + 0.2·EAS + 0.1·OAS
 *   BATI_final = min(BATI_raw, critical-gate cap)
 *
 * No I/O, no clock, no database: the caller supplies the controls, the
 * responses and the assessment date, so results are reproducible and testable.
 *
 * Where this port intentionally differs from the workbook as delivered, the
 * difference is listed in docs/bati-scoring-notes.md (D1–D6) and covered by a
 * test in scoring.test.ts.
 */
import { trustLevel } from "./model";
import {
  BATI_CONFIG,
  SERVICE_CODES,
  type BatiConfig,
  type DimensionName,
  type RiskClass,
  type ServiceCode,
} from "./scoring-config";

export type Applicability = "Yes" | "No" | "Not Yet Determined";
export type TrustLevel = ReturnType<typeof trustLevel>;
export type ConfidenceLabel = BatiConfig["confidenceBands"][number]["label"];
export type GateFlag = "GATE" | "REVIEW" | "";
export type CapReason =
  "none" | "critical-gate" | "critical-review" | "overdue-critical" | "open-critical-incident";

/** Static definition of a control in the methodology. */
export interface ScoringControl {
  controlId: string;
  serviceCode: ServiceCode;
  riskClass: RiskClass;
  critical: boolean;
}

/** What the assessment recorded for one control. A missing response means "not yet determined". */
export interface ControlResponse {
  controlId: string;
  applicability: Applicability;
  /** Control Score 0–4, or null if not yet scored. */
  score: number | null;
  /** Evidence Score 0–4 already resolved from the linked evidence record, or null. */
  evidenceScore?: number | null;
  /** "Pass" | "Fail" | "Failed" | "Partial" | "Not Tested" (case-insensitive). */
  testResult?: string | null;
  /** ISO date (YYYY-MM-DD) the control's action is due. */
  dueDate?: string | null;
}

/** Operational Assurance inputs, each 0–100. */
export interface OasInputs {
  monitoring: number;
  incident: number;
  remediation: number;
  management: number;
}

export interface ScoringContext {
  /** One of SECTORS. Anything else throws UnknownSectorError. */
  sector: string;
  /** Assessment date, ISO YYYY-MM-DD. Replaces the workbook's TODAY(). */
  asOf: string;
  /** Assessor-controlled 0–1 (workbook default 0.8). */
  testingReliability: number;
  oas: OasInputs;
  /** True if a critical AI incident remains open beyond its approved window. */
  openCriticalIncidentBeyondWindow?: boolean;
}

export interface ControlResult {
  controlId: string;
  serviceCode: ServiceCode;
  applicable: boolean;
  weightedDenominator: number;
  cesContribution: number;
  easContribution: number;
  gateFlag: GateFlag;
  overdueCritical: boolean;
}

export interface ServiceResult {
  code: ServiceCode;
  name: string;
  dimension: DimensionName;
  weight: number;
  applicableCount: number;
  sectorMultiplier: number;
  ces: number;
  eas: number;
  combined: number;
}

export interface DimensionResult {
  name: DimensionName;
  weight: number;
  ces: number;
  eas: number;
  combined: number;
}

export interface BatiResult {
  methodologyVersion: string;
  sector: string;
  asOf: string;
  /** Control Effectiveness Score, 0–100. */
  ces: number;
  /** Evidence Assurance Score, 0–100. */
  eas: number;
  /** Operational Assurance Score, 0–100. */
  oas: number;
  raw: number;
  gateCap: number;
  capReason: CapReason;
  /** Final BATI 0–100, unrounded. Null until at least one applicable control has been scored. */
  final: number | null;
  trustLevel: TrustLevel | null;
  /** CES − EAS: how far claimed control effectiveness runs ahead of the evidence behind it. Null if final is null. */
  trustGap: number | null;
  confidence: {
    coverage: number;
    independent: number;
    freshness: number;
    testing: number;
    /** 0–100 Assurance Confidence Index. */
    index: number;
    label: ConfidenceLabel;
  };
  completeness: {
    totalControls: number;
    applicable: number;
    notApplicable: number;
    undetermined: number;
    /** Applicable controls with no score yet. */
    unscoredApplicable: number;
    /** True when every control is resolved (N/A, or applicable and scored). */
    complete: boolean;
  };
  gates: {
    gateControlIds: string[];
    reviewControlIds: string[];
    overdueCriticalControlIds: string[];
  };
  services: ServiceResult[];
  dimensions: DimensionResult[];
  controls: ControlResult[];
}

export class BatiScoringError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BatiScoringError";
  }
}

export class UnknownSectorError extends BatiScoringError {
  constructor(sector: string, known: string[]) {
    super(`Unknown sector "${sector}". Expected one of: ${known.join(", ")}.`);
    this.name = "UnknownSectorError";
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function assertIsoDate(value: string, label: string): void {
  if (!ISO_DATE.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new BatiScoringError(`${label} must be an ISO date (YYYY-MM-DD), got "${value}".`);
  }
}

function assertScore(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 4) {
    throw new BatiScoringError(`${label} must be an integer from 0 to 4, got ${value}.`);
  }
}

function assertRange(value: number, min: number, max: number, label: string): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new BatiScoringError(`${label} must be between ${min} and ${max}, got ${value}.`);
  }
}

/** ISO date `days` before `asOf` (UTC arithmetic, no local-time drift). */
function isoDaysBefore(asOf: string, days: number): string {
  const d = new Date(`${asOf}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

const pct = (num: number, den: number): number => (den > 0 ? (100 * num) / den : 0);

export function computeBati(
  controls: readonly ScoringControl[],
  responses: readonly ControlResponse[],
  ctx: ScoringContext,
  config: BatiConfig = BATI_CONFIG,
): BatiResult {
  const multipliers = (
    config.sectorMultipliers as Record<
      string,
      BatiConfig["sectorMultipliers"][keyof BatiConfig["sectorMultipliers"]]
    >
  )[ctx.sector];
  if (!multipliers) throw new UnknownSectorError(ctx.sector, Object.keys(config.sectorMultipliers));

  assertIsoDate(ctx.asOf, "asOf");
  assertRange(ctx.testingReliability, 0, 1, "testingReliability");
  for (const key of ["monitoring", "incident", "remediation", "management"] as const) {
    assertRange(ctx.oas[key], 0, 100, `oas.${key}`);
  }

  const knownIds = new Set<string>();
  for (const c of controls) {
    if (knownIds.has(c.controlId))
      throw new BatiScoringError(`Duplicate control ${c.controlId} in the methodology.`);
    knownIds.add(c.controlId);
  }
  const responseById = new Map<string, ControlResponse>();
  for (const r of responses) {
    if (!knownIds.has(r.controlId))
      throw new BatiScoringError(`Response for unknown control ${r.controlId}.`);
    if (responseById.has(r.controlId))
      throw new BatiScoringError(`Duplicate response for control ${r.controlId}.`);
    if (r.score !== null) assertScore(r.score, `${r.controlId} score`);
    if (r.evidenceScore != null) assertScore(r.evidenceScore, `${r.controlId} evidenceScore`);
    if (r.dueDate != null) assertIsoDate(r.dueDate, `${r.controlId} dueDate`);
    responseById.set(r.controlId, r);
  }

  const freshnessCutoff = isoDaysBefore(ctx.asOf, config.gates.freshnessWindowDays);

  let sumCes = 0;
  let sumEas = 0;
  let sumDen = 0;
  let applicable = 0;
  let notApplicable = 0;
  let undetermined = 0;
  let unscoredApplicable = 0;
  let scoredApplicable = 0;
  let withEvidence = 0;
  let independentlyAssured = 0;
  let fresh = 0;
  const gateIds: string[] = [];
  const reviewIds: string[] = [];
  const overdueIds: string[] = [];
  const byService = new Map<ServiceCode, { count: number; ces: number; eas: number; den: number }>(
    SERVICE_CODES.map((c) => [c, { count: 0, ces: 0, eas: 0, den: 0 }]),
  );
  const controlResults: ControlResult[] = [];

  for (const control of controls) {
    const r = responseById.get(control.controlId);
    const applicability: Applicability = r?.applicability ?? "Not Yet Determined";
    const isApplicable = applicability === "Yes";
    if (applicability === "No") notApplicable += 1;
    else if (applicability === "Not Yet Determined") undetermined += 1;

    const weight = config.riskWeights[control.riskClass] * multipliers[control.serviceCode];
    const score = r?.score ?? null;
    const evidenceScore = r?.evidenceScore ?? null;
    const denominator = isApplicable ? weight : 0;
    const cesContribution = isApplicable && score !== null ? (score / 4) * weight : 0;
    const easContribution =
      isApplicable && evidenceScore !== null ? (evidenceScore / 4) * weight : 0;

    let gateFlag: GateFlag = "";
    let overdueCritical = false;
    if (isApplicable) {
      applicable += 1;
      if (score === null) unscoredApplicable += 1;
      else scoredApplicable += 1;
      if (evidenceScore !== null) withEvidence += 1;
      if (evidenceScore === 4) independentlyAssured += 1;
      if (
        r?.dueDate != null &&
        r.dueDate >= freshnessCutoff &&
        evidenceScore !== null &&
        evidenceScore > 0
      )
        fresh += 1;

      if (control.critical) {
        const failed = ["fail", "failed"].includes((r?.testResult ?? "").trim().toLowerCase());
        if (score === 0 || failed) gateFlag = "GATE";
        else if (score === 1) gateFlag = "REVIEW";
        overdueCritical = r?.dueDate != null && r.dueDate < ctx.asOf;
      }
    }
    if (gateFlag === "GATE") gateIds.push(control.controlId);
    if (gateFlag === "REVIEW") reviewIds.push(control.controlId);
    if (overdueCritical) overdueIds.push(control.controlId);

    sumCes += cesContribution;
    sumEas += easContribution;
    sumDen += denominator;
    const svc = byService.get(control.serviceCode)!;
    svc.ces += cesContribution;
    svc.eas += easContribution;
    svc.den += denominator;
    if (isApplicable) svc.count += 1;

    controlResults.push({
      controlId: control.controlId,
      serviceCode: control.serviceCode,
      applicable: isApplicable,
      weightedDenominator: denominator,
      cesContribution,
      easContribution,
      gateFlag,
      overdueCritical,
    });
  }

  const ces = pct(sumCes, sumDen);
  const eas = pct(sumEas, sumDen);
  const ow = config.oasWeights;
  const oas =
    ow.monitoring * ctx.oas.monitoring +
    ow.incident * ctx.oas.incident +
    ow.remediation * ctx.oas.remediation +
    ow.management * ctx.oas.management;
  const fw = config.formulaWeights;
  const raw = fw.ces * ces + fw.eas * eas + fw.oas * oas;

  // Gate precedence mirrors the workbook's nested IF: gate, then review, then overdue.
  const g = config.gates;
  let gateCap = 100;
  let capReason: CapReason = "none";
  if (gateIds.length > 0) {
    gateCap = g.criticalGateCap;
    capReason = "critical-gate";
  } else if (reviewIds.length >= g.reviewThreshold) {
    gateCap = g.reviewCap;
    capReason = "critical-review";
  } else if (overdueIds.length > 0) {
    gateCap = g.overdueCriticalCap;
    capReason = "overdue-critical";
  }
  if (ctx.openCriticalIncidentBeyondWindow && g.openCriticalIncidentCap < gateCap) {
    gateCap = g.openCriticalIncidentCap;
    capReason = "open-critical-incident";
  }

  const final = scoredApplicable > 0 ? Math.min(raw, gateCap) : null;

  const cw = config.confidenceWeights;
  const coverage = applicable > 0 ? withEvidence / applicable : 0;
  const independent = applicable > 0 ? independentlyAssured / applicable : 0;
  const freshness = applicable > 0 ? fresh / applicable : 0;
  const confidenceIndex =
    cw.coverage * coverage * 100 +
    cw.independent * independent * 100 +
    cw.freshness * freshness * 100 +
    cw.testing * ctx.testingReliability * 100;
  const confidenceLabel =
    config.confidenceBands.find((b) => confidenceIndex >= b.min)?.label ?? "Low";

  const services: ServiceResult[] = config.services.map((s) => {
    const t = byService.get(s.code)!;
    const sc = pct(t.ces, t.den);
    const se = pct(t.eas, t.den);
    return {
      code: s.code,
      name: s.name,
      dimension: s.dimension,
      weight: s.weight,
      applicableCount: t.count,
      sectorMultiplier: t.count > 0 ? multipliers[s.code] : 1,
      ces: sc,
      eas: se,
      combined: fw.ces * sc + fw.eas * se,
    };
  });

  const dimensions: DimensionResult[] = (
    Object.keys(config.dimensionWeights) as DimensionName[]
  ).map((name) => {
    let n = 0;
    let e = 0;
    let d = 0;
    for (const s of config.services) {
      if (s.dimension !== name) continue;
      const t = byService.get(s.code)!;
      n += t.ces;
      e += t.eas;
      d += t.den;
    }
    const dc = pct(n, d);
    const de = pct(e, d);
    return {
      name,
      weight: config.dimensionWeights[name],
      ces: dc,
      eas: de,
      combined: fw.ces * dc + fw.eas * de,
    };
  });

  return {
    methodologyVersion: config.methodologyVersion,
    sector: ctx.sector,
    asOf: ctx.asOf,
    ces,
    eas,
    oas,
    raw,
    gateCap,
    capReason,
    final,
    trustLevel: final === null ? null : trustLevel(final),
    trustGap: final === null ? null : ces - eas,
    confidence: {
      coverage,
      independent,
      freshness,
      testing: ctx.testingReliability,
      index: confidenceIndex,
      label: confidenceLabel,
    },
    completeness: {
      totalControls: controls.length,
      applicable,
      notApplicable,
      undetermined,
      unscoredApplicable,
      complete: undetermined === 0 && unscoredApplicable === 0,
    },
    gates: {
      gateControlIds: gateIds,
      reviewControlIds: reviewIds,
      overdueCriticalControlIds: overdueIds,
    },
    services,
    dimensions,
    controls: controlResults,
  };
}
