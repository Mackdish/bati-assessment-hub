import { computeBati, type BatiScoreInput, type BatiScore } from "./scoring";

export type ProjectedControl = {
  controlId: string;
  controlScore: number;
  evidenceScore: number;
};

export type SimulationResult = {
  before: BatiScore;
  after: BatiScore;
  scoreUplift: number;
  capChanged: boolean;
  inputsChanged: number;
};

/**
 * Run projections against detached copies only. No server function, Supabase
 * client, mutation callback, or persistence path is reachable from this module.
 */
export function simulateBati(
  source: BatiScoreInput,
  projections: readonly ProjectedControl[],
): SimulationResult {
  const controls = source.controls.map((control) => ({ ...control }));
  const evaluations = source.evaluations.map((evaluation) => ({ ...evaluation }));
  const evidence = source.evidence.map((record) => ({ ...record }));
  const oasInputs = source.oasInputs.map((input) => ({ ...input }));
  const incidents = (source.incidents ?? []).map((incident) => ({
    ...incident,
    ...(incident.control_ids ? { control_ids: [...incident.control_ids] } : {}),
  }));

  const before = computeBati({
    ...source,
    controls: source.controls.map((control) => ({ ...control })),
    evaluations: source.evaluations.map((evaluation) => ({ ...evaluation })),
    evidence: source.evidence.map((record) => ({ ...record })),
    oasInputs: source.oasInputs.map((input) => ({ ...input })),
    incidents,
  });
  if (!before)
    throw new Error(
      "The assessment needs at least one scored control and all four OAS inputs before simulation.",
    );

  const seen = new Set<string>();
  for (const projection of projections) {
    if (seen.has(projection.controlId))
      throw new Error(`Control ${projection.controlId} is selected more than once.`);
    seen.add(projection.controlId);
    if (
      !Number.isInteger(projection.controlScore) ||
      projection.controlScore < 0 ||
      projection.controlScore > 4
    ) {
      throw new Error("Projected control scores must be whole numbers from 0 to 4.");
    }
    if (
      !Number.isInteger(projection.evidenceScore) ||
      projection.evidenceScore < 0 ||
      projection.evidenceScore > 4
    ) {
      throw new Error("Projected evidence scores must be whole numbers from 0 to 4.");
    }
    const evaluation = evaluations.find((row) => row.control_id === projection.controlId);
    if (!evaluation)
      throw new Error(`Control ${projection.controlId} has no assessment response to project.`);
    evaluation.score = projection.controlScore;
    if (evaluation.evidence_id) {
      const linked = evidence.find((row) => row.id === evaluation.evidence_id);
      if (linked) linked.evidence_score = projection.evidenceScore;
      else
        evidence.push({
          id: evaluation.evidence_id,
          evidence_score: projection.evidenceScore,
          review_date: source.asOf,
        });
    } else {
      const projectedEvidenceId = `simulation-only:${projection.controlId}`;
      evaluation.evidence_id = projectedEvidenceId;
      evidence.push({
        id: projectedEvidenceId,
        evidence_score: projection.evidenceScore,
        review_date: source.asOf,
      });
    }
  }

  const after = computeBati({
    ...source,
    controls,
    evaluations,
    evidence,
    oasInputs,
    incidents,
  });
  if (!after) throw new Error("The projected assessment could not be scored.");
  return {
    before,
    after,
    scoreUplift: Number((after.final - before.final).toFixed(2)),
    capChanged: after.gateCap !== before.gateCap || after.gateReason !== before.gateReason,
    inputsChanged: projections.length,
  };
}
