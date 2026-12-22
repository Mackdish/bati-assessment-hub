import { describe, it, expect } from "vitest";
import {
  buildReleaseGate,
  invalidateSignoffsForInputChange,
  validateNextSignoff,
  type ReleaseSignoff,
} from "./release";

const hash = "a".repeat(64);
const signed = (step: number, signer: string): ReleaseSignoff => ({
  step_order: step,
  signoff_type: ["assessor", "independent_reviewer", "management_attestation", "board_committee"][
    step - 1
  ]!,
  signer_id: signer,
  snapshot_hash: hash,
  status: "SIGNED",
});
describe("BATI formal release gate", () => {
  it("requires an independent reviewer different from the assessor", () => {
    const signoffs = [signed(1, "assessor-user")];
    expect(() =>
      validateNextSignoff({
        step: 2,
        signerId: "assessor-user",
        assessorSignerId: "assessor-user",
        signoffs,
        snapshotHash: hash,
      }),
    ).toThrow(/different person/);
    expect(
      validateNextSignoff({
        step: 2,
        signerId: "reviewer-user",
        assessorSignerId: "assessor-user",
        signoffs,
        snapshotHash: hash,
      }).type,
    ).toBe("independent_reviewer");
  });
  it("rejects out-of-order sign-offs and allows the next ordered stage", () => {
    expect(() =>
      validateNextSignoff({
        step: 3,
        signerId: "manager",
        assessorSignerId: "assessor",
        signoffs: [],
        snapshotHash: hash,
      }),
    ).toThrow(/completed in order/);
    const signoffs = [signed(1, "assessor"), signed(2, "reviewer")];
    expect(
      validateNextSignoff({
        step: 3,
        signerId: "manager",
        assessorSignerId: "assessor",
        signoffs,
        snapshotHash: hash,
      }).order,
    ).toBe(3);
  });
  it("invalidates every signed stage when scoring inputs change and retains the reason", () => {
    const signoffs = [signed(1, "assessor"), signed(2, "reviewer"), signed(3, "manager")];
    const invalidated = invalidateSignoffsForInputChange(signoffs, "Evidence record updated");
    expect(invalidated).toHaveLength(3);
    expect(invalidated.every((item) => item.status === "INVALIDATED")).toBe(true);
    expect(
      invalidated.every((item) => item.invalidation_reason === "Evidence record updated"),
    ).toBe(true);
  });
  it("blocks formal issue when any release condition remains unresolved", () => {
    const complete = [
      signed(1, "assessor"),
      signed(2, "reviewer"),
      signed(3, "manager"),
      signed(4, "board"),
    ];
    const lowEvidence = buildReleaseGate({
      snapshotHash: hash,
      evidenceCoverage: 74.99,
      gateCap: 100,
      signoffs: complete,
    });
    expect(lowEvidence.releaseStatus).toBe("NOT READY FOR FORMAL ISSUE");
    expect(lowEvidence.checks.find((item) => item.key === "evidence_coverage")?.status).toBe(
      "BLOCK",
    );
    const capped = buildReleaseGate({
      snapshotHash: hash,
      evidenceCoverage: 90,
      gateCap: 59,
      signoffs: complete,
    });
    expect(capped.releaseStatus).toBe("NOT READY FOR FORMAL ISSUE");
    expect(capped.checks.find((item) => item.key === "no_critical_gate_cap")?.status).toBe("BLOCK");
  });
  it("returns READY only when all seven checks pass for the same snapshot", () => {
    const complete = [
      signed(1, "assessor"),
      signed(2, "reviewer"),
      signed(3, "manager"),
      signed(4, "board"),
    ];
    const result = buildReleaseGate({
      snapshotHash: hash,
      evidenceCoverage: 75,
      gateCap: 100,
      signoffs: complete,
    });
    expect(result.checks).toHaveLength(7);
    expect(result.checks.every((item) => item.status === "PASS")).toBe(true);
    expect(result.releaseStatus).toBe("READY");
  });
  it("blocks release if the reviewer signature is from the assessor", () => {
    const samePerson = [
      signed(1, "same-user"),
      signed(2, "same-user"),
      signed(3, "manager"),
      signed(4, "board"),
    ];
    const result = buildReleaseGate({
      snapshotHash: hash,
      evidenceCoverage: 90,
      gateCap: 100,
      signoffs: samePerson,
    });
    expect(
      result.checks.find((item) => item.key === "independent_reviewer_signoff_2")?.status,
    ).toBe("BLOCK");
    expect(result.releaseStatus).toBe("NOT READY FOR FORMAL ISSUE");
  });
  it("rejects sign-offs tied to an older result hash", () => {
    const result = buildReleaseGate({
      snapshotHash: hash,
      evidenceCoverage: 90,
      gateCap: 100,
      signoffs: [{ ...signed(1, "assessor"), snapshot_hash: "b".repeat(64) }],
    });
    expect(result.checks.find((item) => item.key === "assessor_signoff_1")?.status).toBe("BLOCK");
    expect(result.releaseStatus).toBe("NOT READY FOR FORMAL ISSUE");
  });
});
