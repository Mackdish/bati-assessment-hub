import { describe, expect, it } from "vitest";
import { summariseAssessments } from "./client-assessments";

const base = {
  organizations: [{ id: "o1", name: "Acme" }],
  controls: [{ id: "c1", service_id: "s1", methodology_version_id: "m1" }],
  evaluations: [{ assessment_id: "a2", control_id: "c1", applicability: "Yes", score: 3 }],
  scoreRuns: [{ id: "r1", final_score: 77.3, trust_level: "Managed" }],
};
const assessment = (id: string, status: string, extra: object = {}) => ({
  id,
  reference: id.toUpperCase(),
  organization_id: "o1",
  period: "2026",
  lifecycle_status: status,
  methodology_version_id: "m1",
  latest_score_run_id: "r1",
  updated_at: "2026-12-01",
  ...extra,
});

describe("summariseAssessments", () => {
  it("puts assessments waiting for the user's sign-off first", () => {
    const data: any = {
      ...base,
      assessments: [assessment("a1", "In Progress"), assessment("a2", "Completed")],
      releaseGates: [
        {
          assessment_id: "a2",
          release_status: "NOT READY FOR FORMAL ISSUE",
          can_sign_next: true,
          next_signoff_type: "board_committee",
        },
      ],
    };
    const [first, second] = summariseAssessments(data);
    expect(first!.id).toBe("a2");
    expect(first!.signOffNeeded).toBe(true);
    expect(first!.stageText).toBe("Your Board/Committee sign-off is needed");
    expect(first!.score).toBe(77.3);
    expect(second!.score).toBeNull();
    expect(second!.stageText).toMatch(/once the assessment is completed/);
  });
  it("describes released and waiting assessments", () => {
    const data: any = {
      ...base,
      assessments: [assessment("a1", "Completed"), assessment("a2", "Completed")],
      releaseGates: [
        { assessment_id: "a1", release_status: "READY", can_sign_next: false },
        {
          assessment_id: "a2",
          release_status: "NOT READY FOR FORMAL ISSUE",
          can_sign_next: false,
          next_signoff_type: "independent_reviewer",
        },
      ],
    };
    const byId = Object.fromEntries(summariseAssessments(data).map((s) => [s.id, s]));
    expect(byId["a1"]!.stageText).toMatch(/Formally released/);
    expect(byId["a2"]!.stageText).toBe("Waiting for the Independent Reviewer sign-off");
  });
});
