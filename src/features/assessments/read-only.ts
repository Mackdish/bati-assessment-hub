// Why score entry is locked on an assessment, in plain words, and what fixes it.

export function readOnlyReason(input: {
  demo: boolean;
  status: string;
  paused: boolean;
  isSuperAdmin: boolean;
  isAssigned: boolean;
  /** The caller can edit the assessment's status and assessors. */
  canManage: boolean;
}): { title: string; detail: string; fix?: "edit-assessment" } | null {
  if (input.demo)
    return { title: "Demonstration data", detail: "Sample assessments cannot be edited." };
  if (input.status !== "In Progress") {
    const done = ["Pending Review", "Completed", "Closed"].includes(input.status);
    return done
      ? {
          title: `This assessment is ${input.status}`,
          detail:
            "Its scores are locked so the result stays the one that was reviewed and signed off.",
        }
      : {
          title: `Scores can't be entered yet: this assessment is ${input.status}`,
          detail: input.canManage
            ? 'Edit the assessment, pick a person in the "Lead assessor" list next to Status (the Assessment team names only appear on reports) and set the status to In Progress. The controls then unlock for the assigned assessors.'
            : "An organisation administrator needs to set the status to In Progress and assign the assessors.",
          ...(input.canManage ? { fix: "edit-assessment" as const } : {}),
        };
  }
  if (input.paused)
    return {
      title: "Scoring is paused",
      detail: input.canManage
        ? "Edit the assessment and clear 'Pause assessment input' to continue."
        : "An organisation administrator has paused input on this assessment.",
      ...(input.canManage ? { fix: "edit-assessment" as const } : {}),
    };
  if (!input.isSuperAdmin && !input.isAssigned)
    return {
      title: "You are not an assessor on this assessment",
      detail: input.canManage
        ? "Only the lead and additional assessors can enter scores. Edit the assessment to add yourself."
        : "Only the lead and additional assessors can enter scores. Ask an administrator to add you.",
      ...(input.canManage ? { fix: "edit-assessment" as const } : {}),
    };
  return null;
}
