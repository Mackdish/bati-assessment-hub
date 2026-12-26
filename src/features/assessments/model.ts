import { z } from "zod";
import methodology from "./methodology.json";
import type { Database } from "@/integrations/supabase/types";
import { sectorSchema } from "@/features/bati/scoring-config";
import { ASSESSMENT_TYPES, SCOPE_ELEMENTS } from "./governance";
export const sourceMethodology = methodology;
export type Control = Database["public"]["Tables"]["controls"]["Row"];
export type Evaluation = Database["public"]["Tables"]["control_assessments"]["Row"] & {
  /** Risk class chosen for this assessment (migration 0033); null = the methodology's. */
  risk_class?: string | null;
  /** Copied from a previous assessment and not yet confirmed (migration 0033). */
  needs_confirmation?: boolean;
};
export const RISK_CLASSES = ["Critical", "High", "Standard", "Low"] as const;
export type Assessment = Database["public"]["Tables"]["assessments"]["Row"] & {
  reference_date?: string;
  testing_reliability?: number;
  latest_score_run_id?: string | null;
  /** 'self' when scored by the organisation's own members, 'independent' for Backspace assessors. */
  assurance_type?: "self" | "independent";
  independent_requested?: boolean;
  assessment_type?: string;
  prior_assessment_reference?: string;
  prior_bati_score?: number | string | null;
  assessment_team?: unknown;
  scope_checklist?: unknown;
};
export const statuses = [
  "Draft",
  "Scheduled",
  "In Progress",
  "Pending Review",
  "Completed",
  "Closed",
] as const;
export const evaluationSchema = z.object({
  assessment_id: z.uuid(),
  control_id: z.uuid(),
  expected_revision: z.number().int().min(0),
  applicability: z.enum(["Yes", "No", "Not Yet Determined"]),
  score: z.number().int().min(0).max(4).nullable(),
  finding_severity: z.enum(["None", "Low", "Medium", "High", "Critical"]),
  control_owner: z.string().max(200),
  due_date: z.iso.date().or(z.literal("")),
  evidence_id: z.uuid().or(z.literal("")),
  test_result: z.enum(["Pass", "Partial", "Fail", "Not Tested", "N/A"]),
  assessor_notes: z.string().max(10000),
  risk_class: z.enum(RISK_CLASSES).or(z.literal("")).default(""),
  needs_confirmation: z.boolean().default(false),
});
export type EvaluationInput = z.infer<typeof evaluationSchema>;
export const assessmentSchema = z
  .object({
    id: z.uuid().optional(),
    organization_id: z.uuid(),
    period: z.string().trim().min(1).max(80),
    reference_date: z.iso.date(),
    sector: sectorSchema,
    start_date: z.iso.date(),
    end_date: z.iso.date(),
    scope: z.string().trim().min(1).max(10000),
    priority: z.enum(["Low", "Normal", "High", "Critical"]),
    lifecycle_status: z.enum(statuses),
    lead_id: z.uuid().or(z.literal("")),
    additional_assessors: z.array(z.uuid()),
    paused: z.boolean(),
    duplicate_authorized: z.boolean(),
    duplicate_reason: z.string().max(500),
    independent_requested: z.boolean().optional(),
    assessment_type: z.enum(ASSESSMENT_TYPES).optional(),
    prior_assessment_reference: z.string().trim().max(80).optional(),
    prior_bati_score: z.number().min(0).max(100).nullable().optional(),
    assessment_team: z.record(z.string(), z.string().max(160)).optional(),
    scope_checklist: z
      .array(
        z.object({
          element: z.enum(SCOPE_ELEMENTS),
          included: z.union([z.boolean(), z.literal("Partial")]).nullable(),
          notes: z.string().max(500),
        }),
      )
      .max(20)
      .optional(),
  })
  .refine((v) => v.end_date >= v.start_date, {
    message: "End date must be on or after start date",
    path: ["end_date"],
  })
  .refine((v) => !v.duplicate_authorized || v.duplicate_reason.trim().length > 0, {
    message: "Explain the authorised duplicate",
    path: ["duplicate_reason"],
  });
export type AssessmentInput = z.infer<typeof assessmentSchema>;
export function isResolved(input: { applicability: string; score: number | null } | undefined) {
  return input?.applicability === "No" || (input?.applicability === "Yes" && input.score !== null);
}
export function completion(
  controls: { id: string; service_id: string }[],
  evaluations: { control_id: string; applicability: string; score: number | null }[],
) {
  const map = new Map(evaluations.map((e) => [e.control_id, e]));
  const assessed = controls.filter((c) => isResolved(map.get(c.id))).length;
  const excluded = controls.filter((c) => map.get(c.id)?.applicability === "No").length;
  const applicable = controls.filter((c) => map.get(c.id)?.applicability === "Yes").length;
  return {
    total: controls.length,
    assessed,
    excluded,
    applicable,
    outstanding: controls.length - assessed,
    percent: controls.length ? Math.round((assessed / controls.length) * 100) : 0,
  };
}
export function controlInput(
  assessmentId: string,
  controlId: string,
  e?: Evaluation,
): EvaluationInput {
  return {
    assessment_id: assessmentId,
    control_id: controlId,
    expected_revision: e?.revision ?? 0,
    applicability:
      e?.applicability === "Yes" ? "Yes" : e?.applicability === "No" ? "No" : "Not Yet Determined",
    score: e?.score ?? null,
    finding_severity:
      e?.finding_severity === "Critical"
        ? "Critical"
        : e?.finding_severity === "High"
          ? "High"
          : e?.finding_severity === "Medium"
            ? "Medium"
            : e?.finding_severity === "Low"
              ? "Low"
              : "None",
    control_owner: e?.control_owner ?? "",
    due_date: e?.due_date ?? "",
    evidence_id: e?.evidence_id ?? "",
    test_result:
      e?.test_result === "Pass"
        ? "Pass"
        : e?.test_result === "Fail"
          ? "Fail"
          : e?.test_result === "Partial"
            ? "Partial"
            : e?.test_result === "N/A"
              ? "N/A"
              : "Not Tested",
    assessor_notes: e?.assessor_notes ?? "",
    risk_class: (RISK_CLASSES as readonly string[]).includes(e?.risk_class ?? "")
      ? (e!.risk_class as (typeof RISK_CLASSES)[number])
      : "",
    needs_confirmation: e?.needs_confirmation ?? false,
  };
}
