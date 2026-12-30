// Faster assessment set-up: values the platform already knows, and "create and start scoring".
import { SECTORS, type Sector } from "@/features/bati/scoring-config";
import { normaliseScope, normaliseTeam, type AssessmentType } from "./governance";
import type { AssessmentInput } from "./model";

type OrgLike = { id: string; sector?: string | null };
type AssessmentLike = {
  id: string;
  organization_id: string;
  reference: string;
  lifecycle_status: string;
  scope?: string | null;
  assessment_team?: unknown;
  scope_checklist?: unknown;
  reference_date?: string | null;
  created_at?: string | null;
  is_demo?: boolean | null;
};

export const DEFAULT_ASSESSMENT_DAYS = 30;

export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Dates and period for a new assessment starting today. */
export function newAssessmentDates(today: string) {
  return {
    period: today.slice(0, 4),
    reference_date: today,
    start_date: today,
    end_date: addDays(today, DEFAULT_ASSESSMENT_DAYS),
  };
}

export type Prefill = {
  values: Partial<AssessmentInput>;
  /** Plain-language list of what was filled in, for a note on the form. */
  filled: string[];
  /** Reference of the assessment the team and scope came from. */
  source: string | null;
};

/**
 * Values for a new assessment of an organisation: its sector, and the team names, scope and
 * scope checklist of its most recent assessment. The type becomes Periodic when the
 * organisation already has a completed assessment.
 */
export function prefillForOrganisation(
  organizationId: string,
  organizations: OrgLike[],
  assessments: AssessmentLike[],
): Prefill {
  const values: Partial<AssessmentInput> = {};
  const filled: string[] = [];
  const org = organizations.find((o) => o.id === organizationId);
  if (org?.sector && (SECTORS as readonly string[]).includes(org.sector)) {
    values.sector = org.sector as Sector;
    filled.push("sector");
  }
  const previous = assessments
    .filter((a) => a.organization_id === organizationId && !a.is_demo)
    .sort((a, b) =>
      String(b.created_at ?? b.reference_date ?? "").localeCompare(
        String(a.created_at ?? a.reference_date ?? ""),
      ),
    );
  const last = previous[0];
  if (last) {
    const team = normaliseTeam(last.assessment_team);
    if (Object.keys(team).length) {
      values.assessment_team = team as Record<string, string>;
      filled.push("assessment team names");
    }
    if (last.scope?.trim()) {
      values.scope = last.scope.trim();
      filled.push("scope");
    }
    const checklist = normaliseScope(last.scope_checklist);
    if (checklist.some((item) => item.included !== null)) {
      values.scope_checklist = checklist;
      filled.push("scope checklist");
    }
  }
  if (previous.some((a) => ["Completed", "Closed"].includes(a.lifecycle_status))) {
    values.assessment_type = "Periodic" as AssessmentType;
    filled.push("assessment type (Periodic)");
  }
  return { values, filled, source: filled.length && last ? last.reference : null };
}

export type StartPlan =
  | {
      ok: true;
      values: Pick<AssessmentInput, "lifecycle_status" | "lead_id" | "additional_assessors">;
      selfLead: boolean;
    }
  | { ok: false; error: string };

/**
 * "Create and start scoring": In Progress, with the chosen lead, or the person creating the
 * assessment when they can score for this organisation.
 */
export function planStart(
  form: Pick<AssessmentInput, "lead_id" | "additional_assessors">,
  me: string | undefined,
  assessorIds: string[],
): StartPlan {
  const lead = form.lead_id || (me && assessorIds.includes(me) ? me : "");
  if (!lead)
    return {
      ok: false,
      error:
        'Choose who enters the scores in the "Lead assessor" list, then press Create and start scoring again. You can only be the lead yourself if your role can score for this organisation.',
    };
  return {
    ok: true,
    selfLead: !form.lead_id,
    values: {
      lifecycle_status: "In Progress",
      lead_id: lead,
      additional_assessors: form.additional_assessors.filter((id) => id !== lead),
    },
  };
}
