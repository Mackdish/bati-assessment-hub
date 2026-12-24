import { describe, expect, it } from "vitest";
import { setupSteps } from "./setup";

const counts = {
  profileComplete: true,
  teamInvited: false,
  regulationsLoaded: false,
  aiSystemsAdded: false,
  reportsIssued: false,
};

describe("setupSteps", () => {
  it("ticks off steps from the organisation's own data", () => {
    const empty = setupSteps({ assessments: [], controls: [], evaluations: [] }, "o1", counts);
    expect(empty.map((s) => s.done)).toEqual([
      true,
      false,
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
    expect(empty.find((s) => s.key === "score")!.section).toBe("assessments");

    const data = {
      assessments: [{ id: "a1", organization_id: "o1", methodology_version_id: "m" }],
      controls: [{ id: "c1", service_id: "s", methodology_version_id: "m" }],
      evaluations: [{ assessment_id: "a1", control_id: "c1", applicability: "Yes", score: 3 }],
      releaseGates: [{ assessment_id: "a1", release_status: "READY" }],
    };
    const steps = setupSteps(data, "o1", { ...counts, reportsIssued: true });
    expect(steps.filter((s) => s.done).map((s) => s.key)).toEqual([
      "profile",
      "assessment",
      "score",
      "signoff",
      "reports",
    ]);
    expect(steps.find((s) => s.key === "score")!.assessmentId).toBe("a1");
  });

  it("ignores other organisations' assessments", () => {
    const steps = setupSteps(
      { assessments: [{ id: "x", organization_id: "other" }], controls: [], evaluations: [] },
      "o1",
      counts,
    );
    expect(steps.find((s) => s.key === "assessment")!.done).toBe(false);
  });
});
