export const releaseSteps = [
  { order: 1, type: "assessor", label: "Assessor", permission: "assessment.update" },
  {
    order: 2,
    type: "independent_reviewer",
    label: "Independent Reviewer",
    permission: "assessment.review",
  },
  {
    order: 3,
    type: "management_attestation",
    label: "Management Attestation",
    permission: "assessment.attest",
  },
  {
    order: 4,
    type: "board_committee",
    label: "Board/Committee",
    permission: "assessment.board_signoff",
  },
] as const;

export type ReleaseSignoff = {
  step_order: number;
  signoff_type: string;
  signer_id: string;
  snapshot_hash: string;
  status: "SIGNED" | "INVALIDATED";
  invalidation_reason?: string | null;
};
export type ReleaseGateInput = {
  snapshotHash: string | null;
  evidenceCoverage: number;
  gateCap: number | null;
  signoffs: ReleaseSignoff[];
};
export type ReleaseCheck = {
  key: string;
  label: string;
  status: "PASS" | "BLOCK";
  detail: string;
  fixTarget: "results" | "evidence" | "release-signoffs";
};

export function buildReleaseGate(input: ReleaseGateInput) {
  const valid = input.signoffs.filter(
    (s) => s.status === "SIGNED" && !!input.snapshotHash && s.snapshot_hash === input.snapshotHash,
  );
  const has = (step: number) => valid.some((s) => s.step_order === step);
  const assessor = valid.find((s) => s.step_order === 1);
  const reviewer = valid.find((s) => s.step_order === 2);
  const assessorPass = !!assessor;
  const reviewerPass = !!reviewer && assessorPass && reviewer.signer_id !== assessor.signer_id;
  const managementPass = has(3) && reviewerPass;
  const boardPass = has(4) && managementPass;
  const stagePass = (step: number) =>
    step === 1 ? assessorPass : step === 2 ? reviewerPass : step === 3 ? managementPass : boardPass;
  const checks: ReleaseCheck[] = [
    {
      key: "assessment_scored",
      label: "Assessment scored",
      status: input.snapshotHash ? "PASS" : "BLOCK",
      detail: input.snapshotHash
        ? "A current score snapshot is available."
        : "Score the assessment and persist the latest result.",
      fixTarget: "results",
    },
    {
      key: "evidence_coverage",
      label: "Evidence coverage ≥ 75%",
      status: input.evidenceCoverage >= 75 ? "PASS" : "BLOCK",
      detail: `${input.evidenceCoverage.toFixed(2)}% of applicable controls have linked evidence.`,
      fixTarget: "evidence",
    },
    {
      key: "no_critical_gate_cap",
      label: "No critical gate cap",
      status:
        input.snapshotHash && input.gateCap !== null && input.gateCap >= 100 ? "PASS" : "BLOCK",
      detail:
        input.gateCap !== null && input.gateCap < 100
          ? "A scoring gate cap is active."
          : "No scoring gate cap is active.",
      fixTarget: "results",
    },
    ...releaseSteps.map((step) => ({
      key: `${step.type}_signoff_${step.order}`,
      label: `${step.label} sign-off`,
      status: stagePass(step.order) ? ("PASS" as const) : ("BLOCK" as const),
      detail: stagePass(step.order)
        ? "Signed against the current result snapshot."
        : `${step.label} must sign the current result snapshot.`,
      fixTarget: "release-signoffs" as const,
    })),
  ];
  return {
    checks,
    releaseStatus: checks.every((check) => check.status === "PASS")
      ? ("READY" as const)
      : ("NOT READY FOR FORMAL ISSUE" as const),
    signoffs: valid,
  };
}

export function validateNextSignoff(input: {
  step: number;
  signerId: string;
  assessorSignerId?: string | null;
  signoffs: ReleaseSignoff[];
  snapshotHash: string;
}) {
  const step = releaseSteps.find((item) => item.order === input.step);
  if (!step) throw new Error("Unknown sign-off stage");
  const active = input.signoffs.filter(
    (s) => s.status === "SIGNED" && s.snapshot_hash === input.snapshotHash,
  );
  if (active.some((s) => s.step_order === input.step))
    throw new Error("This sign-off stage has already been completed for the current result");
  if (input.step > 1 && !active.some((s) => s.step_order === input.step - 1))
    throw new Error("Sign-offs must be completed in order; complete the preceding stage first");
  if (input.step === 2 && (!input.assessorSignerId || input.assessorSignerId === input.signerId))
    throw new Error("The independent reviewer must be a different person from the assessor");
  return step;
}

export function invalidateSignoffsForInputChange(signoffs: ReleaseSignoff[], reason: string) {
  return signoffs
    .filter((s) => s.status === "SIGNED")
    .map((signoff) => ({
      ...signoff,
      status: "INVALIDATED" as const,
      invalidation_reason: reason,
    }));
}
