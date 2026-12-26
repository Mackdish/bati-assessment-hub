// "What's next" for an assessment: the single next action and who owns it.

export type NextStepTarget = "assessments" | "controls" | "results" | "evidence";
export type NextStep = {
  tone: "action" | "waiting" | "done" | "blocked";
  title: string;
  detail: string;
  owner?: string;
  action?: { label: string; target: NextStepTarget };
};

const SIGNOFF_LABELS: Record<string, string> = {
  assessor: "assessor",
  independent_reviewer: "independent reviewer",
  management_attestation: "management attestation",
  board_committee: "board or committee",
};
const SIGNOFF_ROLES: Record<string, string> = {
  assessor: "an assigned assessor",
  independent_reviewer: "someone with the Independent Reviewer role (not the assessor)",
  management_attestation: "someone with the Management Attestor role",
  board_committee: "someone with the Board Committee role",
};

export function nextStepFor(input: {
  status: string;
  paused?: boolean;
  /** Applicable controls still to score. */
  remaining: number;
  leadName?: string | null;
  /** Answers copied from the previous assessment and not yet confirmed. */
  toConfirm?: number;
  /** The caller is assigned to score this assessment. */
  canScore: boolean;
  gate?: {
    release_status?: string;
    next_signoff_type?: string | null;
    can_sign_next?: boolean;
    checks?: { key: string; label: string; detail: string; status: string; fix_target?: string }[];
  } | null;
  reportsIssued?: boolean;
}): NextStep {
  const { status, gate } = input;
  if (status === "Closed")
    return { tone: "done", title: "Closed", detail: "This assessment is closed and read only." };
  if (status === "Draft" || status === "Scheduled")
    return input.leadName
      ? {
          tone: "action",
          title: "Start the assessment",
          detail: `Set the status to In Progress so ${input.leadName} can start scoring.`,
          owner: "Organisation administrator",
          action: { label: "Edit assessment", target: "assessments" },
        }
      : {
          tone: "action",
          title: "Assign a lead assessor",
          detail: "Choose who will score the controls, then set the status to In Progress.",
          owner: "Organisation administrator",
          action: { label: "Edit assessment", target: "assessments" },
        };
  if (input.paused)
    return {
      tone: "blocked",
      title: "Assessment paused",
      detail: "Scoring is paused. An administrator can resume it from the assessment list.",
      owner: "Organisation administrator",
      action: { label: "Edit assessment", target: "assessments" },
    };
  if (status === "In Progress") {
    if (input.remaining > 0)
      return {
        tone: input.canScore ? "action" : "waiting",
        title: `${input.remaining} control${input.remaining === 1 ? "" : "s"} left to score`,
        detail: input.canScore
          ? "Score each applicable control and link its evidence, or import a spreadsheet."
          : "The assessors are scoring the controls.",
        owner: input.leadName ? `${input.leadName} (lead assessor)` : "Assigned assessors",
        ...(input.canScore
          ? { action: { label: "Score controls", target: "controls" as const } }
          : {}),
      };
    if (input.toConfirm)
      return {
        tone: input.canScore ? "action" : "waiting",
        title: `${input.toConfirm} copied answer${input.toConfirm === 1 ? "" : "s"} to confirm`,
        detail:
          "These were copied from the previous assessment. Check each one, change what is different, or confirm it as it is. The assessment cannot be completed before then.",
        owner: input.leadName ? `${input.leadName} (lead assessor)` : "Assigned assessors",
        ...(input.canScore
          ? { action: { label: "Review copied answers", target: "controls" as const } }
          : {}),
      };
    return {
      tone: "action",
      title: "All controls scored: mark it completed",
      detail: "Set the status to Completed (or Pending Review) to start the sign-offs.",
      owner: "Organisation administrator",
      action: { label: "Edit assessment", target: "assessments" },
    };
  }
  if (status === "Pending Review")
    return {
      tone: "waiting",
      title: "Awaiting review",
      detail: "The result is being reviewed. Set the status to Completed to start the sign-offs.",
      owner: "Organisation administrator",
      action: { label: "Edit assessment", target: "assessments" },
    };
  // Completed: release checks, then sign-offs in order, then reports.
  const failing = (gate?.checks ?? []).find(
    (c) => c.status !== "PASS" && !c.key.endsWith("signoff") && c.key !== "management_attestation",
  );
  if (failing)
    return {
      tone: "blocked",
      title: `Fix before sign-off: ${failing.label}`,
      detail: failing.detail,
      action: {
        label: failing.fix_target === "evidence" ? "Open evidence" : "Open results",
        target: failing.fix_target === "evidence" ? "evidence" : "results",
      },
    };
  const next = gate?.next_signoff_type;
  if (next)
    return gate?.can_sign_next
      ? {
          tone: "action",
          title: `Your ${SIGNOFF_LABELS[next] ?? next} sign-off is needed`,
          detail: "Review the result and record your sign-off.",
          owner: "You",
          action: { label: "Review and sign", target: "results" },
        }
      : {
          tone: "waiting",
          title: `Waiting for the ${SIGNOFF_LABELS[next] ?? next} sign-off`,
          detail: `To be signed by ${SIGNOFF_ROLES[next] ?? "an authorised signer"}.`,
          action: { label: "View results", target: "results" },
        };
  if (gate?.release_status === "READY" && !input.reportsIssued)
    return {
      tone: "action",
      title: "Signed off: issue the formal reports",
      detail: "Issue the Board Report, Assessment Report and Trust Passport.",
      owner: "Organisation administrator",
      action: { label: "Issue reports", target: "results" },
    };
  return {
    tone: "done",
    title: "Complete",
    detail: input.reportsIssued
      ? "Signed off and reports issued. Plan the next periodic assessment."
      : "Signed off.",
    action: { label: "View results", target: "results" },
  };
}
