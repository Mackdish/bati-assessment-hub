import { describe, expect, it } from "vitest";
import { nextStepFor } from "./next-step";

const base = { remaining: 0, canScore: false, leadName: "Jane" };

describe("nextStepFor", () => {
  it("walks the assessment lifecycle in order", () => {
    expect(nextStepFor({ ...base, status: "Draft", leadName: null }).title).toBe(
      "Assign a lead assessor",
    );
    expect(nextStepFor({ ...base, status: "Draft" }).title).toBe("Start the assessment");
    const scoring = nextStepFor({ ...base, status: "In Progress", remaining: 42, canScore: true });
    expect(scoring).toMatchObject({
      title: "42 controls left to score",
      owner: "Jane (lead assessor)",
      action: { target: "controls" },
    });
    expect(nextStepFor({ ...base, status: "In Progress", remaining: 0 }).title).toMatch(
      /mark it completed/,
    );
  });

  it("shows failing release checks, then sign-offs, then reports", () => {
    const checks = [
      {
        key: "evidence_coverage",
        label: "Evidence coverage ≥ 75%",
        detail: "60%",
        status: "FAIL",
        fix_target: "evidence",
      },
      { key: "assessor_signoff", label: "Assessor sign-off", detail: "", status: "FAIL" },
    ];
    expect(
      nextStepFor({
        ...base,
        status: "Completed",
        gate: { checks, next_signoff_type: "assessor" },
      }),
    ).toMatchObject({ tone: "blocked", action: { target: "evidence" } });
    const signing = { checks: [checks[1]!], next_signoff_type: "independent_reviewer" };
    expect(nextStepFor({ ...base, status: "Completed", gate: signing }).title).toBe(
      "Waiting for the independent reviewer sign-off",
    );
    expect(
      nextStepFor({ ...base, status: "Completed", gate: { ...signing, can_sign_next: true } })
        .owner,
    ).toBe("You");
    const ready = { release_status: "READY", checks: [] };
    expect(nextStepFor({ ...base, status: "Completed", gate: ready }).title).toMatch(/issue/);
    expect(
      nextStepFor({ ...base, status: "Completed", gate: ready, reportsIssued: true }).tone,
    ).toBe("done");
  });

  it("asks for copied answers to be confirmed before completion", () => {
    const step = nextStepFor({ ...base, status: "In Progress", toConfirm: 12, canScore: true });
    expect(step).toMatchObject({
      title: "12 copied answers to confirm",
      action: { target: "controls" },
    });
  });
});
