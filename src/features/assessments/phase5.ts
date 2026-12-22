export type IssuedAssessmentRow = {
  assessment: {
    id: string;
    organization_id: string;
    latest_score_run_id: string | null;
    score_input_revision: number;
    reference_date?: string | null;
    reference?: string;
    period?: string;
  };
  run: {
    id: string;
    assessment_id: string;
    source_revision: number;
    final_score: number;
    service_scores: Array<any>;
    dimension_scores: Array<any>;
    [key: string]: unknown;
  };
};

export function selectIssuedAssessments(
  assessments: readonly any[],
  releaseGates: readonly any[],
  scoreRuns: readonly any[],
): IssuedAssessmentRow[] {
  const readyIds = new Set(
    releaseGates
      .filter((gate) => gate?.release_status === "READY" && !!gate.snapshot_hash)
      .map((gate) => gate.assessment_id),
  );
  return assessments.flatMap((assessment) => {
    if (!readyIds.has(assessment.id) || !assessment.latest_score_run_id) return [];
    const run = scoreRuns.find((row) => row.id === assessment.latest_score_run_id);
    if (!run || (run.assessment_id && run.assessment_id !== assessment.id)) return [];
    if (Number(run.source_revision) !== Number(assessment.score_input_revision)) return [];
    return [{ assessment, run }];
  });
}
