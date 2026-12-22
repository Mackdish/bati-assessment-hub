import { describe, expect, it } from "vitest";
import { selectIssuedAssessments } from "./phase5";

describe("Phase 5 issued assessment history", () => {
  it("includes only READY releases with the current score revision", () => {
    const assessments = [
      {
        id: "issued",
        organization_id: "org",
        latest_score_run_id: "run-1",
        score_input_revision: 4,
        reference_date: "2026-01-01",
      },
      {
        id: "draft",
        organization_id: "org",
        latest_score_run_id: "run-2",
        score_input_revision: 2,
      },
      {
        id: "stale",
        organization_id: "org",
        latest_score_run_id: "run-3",
        score_input_revision: 5,
      },
      {
        id: "not-ready",
        organization_id: "org",
        latest_score_run_id: "run-4",
        score_input_revision: 1,
      },
    ];
    const gates = [
      { assessment_id: "issued", release_status: "READY", snapshot_hash: "a".repeat(64) },
      { assessment_id: "draft", release_status: "NOT READY FOR FORMAL ISSUE" },
      { assessment_id: "stale", release_status: "READY", snapshot_hash: "b".repeat(64) },
      { assessment_id: "not-ready", release_status: "NOT READY FOR FORMAL ISSUE" },
    ];
    const runs = [
      { id: "run-1", assessment_id: "issued", source_revision: 4, final_score: 82 },
      { id: "run-2", assessment_id: "draft", source_revision: 2, final_score: 65 },
      { id: "run-3", assessment_id: "stale", source_revision: 4, final_score: 70 },
      { id: "run-4", assessment_id: "not-ready", source_revision: 1, final_score: 90 },
    ];
    expect(
      selectIssuedAssessments(assessments, gates, runs).map((row) => row.assessment.id),
    ).toEqual(["issued"]);
  });
  it("excludes a READY release without a current score run", () => {
    expect(
      selectIssuedAssessments(
        [{ id: "a", latest_score_run_id: null }],
        [{ assessment_id: "a", release_status: "READY", snapshot_hash: "a".repeat(64) }],
        [],
      ),
    ).toEqual([]);
  });
});
