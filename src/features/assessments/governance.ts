// Client assessment governance from the BATI v1.2 workbook ("Client Profile &
// Sign-Off"). The database (migration 0026) accepts exactly these values.

export const ASSESSMENT_TYPES = [
  "Initial",
  "Periodic",
  "Reassessment",
  "Post-Remediation",
] as const;
export type AssessmentType = (typeof ASSESSMENT_TYPES)[number];

export const TEAM_ROLES = [
  { key: "assessment_lead", label: "Assessment Lead" },
  { key: "independent_reviewer", label: "Independent Reviewer" },
  { key: "management_sponsor", label: "Management Sponsor" },
  { key: "model_risk_owner", label: "AI / Model Risk Owner" },
  { key: "ciso", label: "CISO / Technology Representative" },
  { key: "dpo", label: "DPO / Privacy Representative" },
  { key: "compliance_lead", label: "Compliance / Regulatory Lead" },
  { key: "board_chair", label: "Board / Committee Chair" },
] as const;
export type TeamRoleKey = (typeof TEAM_ROLES)[number]["key"];
export type AssessmentTeam = Partial<Record<TeamRoleKey, string>>;

export const SCOPE_ELEMENTS = [
  "AI Systems / Use Cases",
  "AI Models",
  "GenAI Applications",
  "Agentic AI",
  "Third-Party AI",
  "Customer-impacting AI",
  "Personal Data Processing",
  "Regulatory Obligations",
  "AI Incidents / Events",
  "Remediation Programme",
] as const;
export type ScopeItem = {
  element: (typeof SCOPE_ELEMENTS)[number];
  /** Yes, No or Partial (workbook scope check); booleans are from before Partial existed. */
  included: boolean | "Partial" | null;
  notes: string;
};

/** The workbook's standard attestation for each sign-off stage (editable before signing). */
export const STANDARD_ATTESTATIONS: Record<string, string> = {
  assessor:
    "I confirm the assessment was performed within the stated scope and the evidence trail supports the recorded results.",
  independent_reviewer:
    "I confirm that the assessment methodology, sampling and scoring were reviewed for consistency and material exceptions are disclosed.",
  management_attestation:
    "Management confirms that the information provided is materially complete to the best of its knowledge and accepts responsibility for the remediation actions.",
  board_committee:
    "The Board / authorised committee has received the BATI™ result, key risks and remediation priorities.",
};

/** A full checklist (every element once), keeping any saved answers. */
export function normaliseScope(saved: unknown): ScopeItem[] {
  const list = Array.isArray(saved) ? (saved as Partial<ScopeItem>[]) : [];
  return SCOPE_ELEMENTS.map((element) => {
    const found = list.find((item) => item?.element === element);
    return {
      element,
      included:
        typeof found?.included === "boolean" || found?.included === "Partial"
          ? found.included
          : null,
      notes: typeof found?.notes === "string" ? found.notes.slice(0, 500) : "",
    };
  });
}

/** Team names trimmed, empty roles dropped, unknown keys ignored. */
export function normaliseTeam(saved: unknown): AssessmentTeam {
  const source = saved && typeof saved === "object" ? (saved as Record<string, unknown>) : {};
  const team: AssessmentTeam = {};
  for (const { key } of TEAM_ROLES) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) team[key] = value.trim().slice(0, 160);
  }
  return team;
}

/** The most recent completed assessment of an organisation, to suggest as the prior one. */
export function suggestPrior<
  A extends {
    id: string;
    organization_id: string;
    reference: string;
    lifecycle_status: string;
    reference_date?: string | null;
    latest_score_run_id?: string | null;
  },
>(
  assessments: A[],
  scoreRuns: { id: string; final_score?: number | string | null }[],
  organizationId: string,
  excludeId?: string,
): { reference: string; score: number | null } | null {
  const done = assessments
    .filter(
      (a) =>
        a.organization_id === organizationId &&
        a.id !== excludeId &&
        ["Completed", "Closed"].includes(a.lifecycle_status),
    )
    .sort((x, y) => String(y.reference_date ?? "").localeCompare(String(x.reference_date ?? "")));
  const last = done[0];
  if (!last) return null;
  const run = scoreRuns.find((r) => r.id === last.latest_score_run_id);
  const score = run?.final_score != null ? Number(run.final_score) : null;
  return { reference: last.reference, score: Number.isFinite(score) ? score : null };
}
