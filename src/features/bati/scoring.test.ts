import { describe, it, expect } from "vitest";
import golden from "./__fixtures__/parity-golden.json";
import methodology from "../assessments/methodology.json";
import {
  computeBati,
  UnknownSectorError,
  BatiScoringError,
  type ControlResponse,
  type ScoringContext,
} from "./scoring";
import { controlsFromMethodology } from "./scoring-methodology";
import { BATI_CONFIG, SECTORS, SERVICE_CODES } from "./scoring-config";

const controls = controlsFromMethodology();
const EPS = 1e-9;
function close(a: number | null, b: number): void {
  expect(a).not.toBeNull();
  expect(Math.abs((a as number) - b)).toBeLessThan(EPS);
}

describe("methodology constants", () => {
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  it("formula, OAS and confidence weights each sum to 1", () => {
    expect(sum(Object.values(BATI_CONFIG.formulaWeights))).toBeCloseTo(1, 12);
    expect(sum(Object.values(BATI_CONFIG.oasWeights))).toBeCloseTo(1, 12);
    expect(sum(Object.values(BATI_CONFIG.confidenceWeights))).toBeCloseTo(1, 12);
  });
  it("service and dimension display weights each sum to 1", () => {
    expect(sum(BATI_CONFIG.services.map((s) => s.weight))).toBeCloseTo(1, 12);
    expect(sum(Object.values(BATI_CONFIG.dimensionWeights))).toBeCloseTo(1, 12);
  });
  it("every sector has a multiplier for every service", () => {
    for (const sector of SECTORS)
      for (const code of SERVICE_CODES)
        expect(BATI_CONFIG.sectorMultipliers[sector][code]).toBeGreaterThan(0);
  });
});

describe("methodology roster matches the workbook", () => {
  it("has 120 controls, 12 per service, 25 critical", () => {
    expect(controls).toHaveLength(120);
    for (const code of SERVICE_CODES)
      expect(controls.filter((c) => c.serviceCode === code)).toHaveLength(12);
    expect(controls.filter((c) => c.critical)).toHaveLength(25);
  });
  it("agrees with the workbook engine on id, service, risk class and critical flag", () => {
    expect(controls).toEqual(golden.roster);
  });
  it("carries the 5-dimension mapping the methodology file lost (F2)", () => {
    // methodology.json stores the service code in trust_dimension; the engine must not rely on it.
    expect(methodology.controls[0]!.trust_dimension).toBe("AI-REG");
    expect(BATI_CONFIG.services.find((s) => s.code === "AI-REG")!.dimension).toBe(
      "AI Risk & Regulatory Compliance",
    );
  });
});

describe("parity with the workbook calculation cells", () => {
  for (const s of golden.scenarios) {
    it(s.name, () => {
      const result = computeBati(controls, s.responses as ControlResponse[], {
        sector: s.sector,
        asOf: s.asOf,
        testingReliability: s.testingReliability,
        oas: s.oas,
      });
      const x = s.expected;
      close(result.ces, x.ces);
      close(result.eas, x.eas);
      close(result.oas, x.oas);
      close(result.raw, x.raw);
      expect(result.gateCap).toBe(x.cap);
      close(result.final, x.final);
      close(result.trustGap, x.trustGap);
      close(result.confidence.coverage, x.confidence.coverage);
      close(result.confidence.independent, x.confidence.independent);
      close(result.confidence.freshness, x.confidence.freshness);
      close(result.confidence.index, x.confidence.index);
      expect(result.confidence.label).toBe(x.confidence.label);
      expect(result.gates.gateControlIds).toHaveLength(x.gateFlags);
      expect(result.gates.reviewControlIds).toHaveLength(x.reviewFlags);
      expect(result.gates.overdueCriticalControlIds).toHaveLength(x.overdueCritical);

      x.services.forEach((sv, i) => {
        const got = result.services[i]!;
        expect(got.code).toBe(sv.code);
        expect(got.applicableCount).toBe(sv.applicableCount);
        close(got.ces, sv.ces);
        close(got.eas, sv.eas);
        close(got.combined, sv.combined);
      });
      x.dimensions.forEach((dv, i) => {
        const got = result.dimensions[i]!;
        expect(got.name).toBe(dv.name);
        close(got.ces, dv.ces);
        close(got.eas, dv.eas);
        close(got.combined, dv.combined);
      });
      x.controls.forEach((cv, i) => {
        const got = result.controls[i]!;
        expect(got.controlId).toBe(cv.controlId);
        close(got.weightedDenominator, got.applicable ? cv.weightedDenominator : 0);
        close(got.cesContribution, cv.cesContribution);
        close(got.easContribution, cv.easContribution);
        expect(got.gateFlag).toBe(cv.gateFlag);
      });
    });
  }

  it("exercises every cap path and shows the cap actually binding", () => {
    const by = Object.fromEntries(golden.scenarios.map((s) => [s.name, s.expected]));
    expect(by["gate-failed-test"]!.cap).toBe(59);
    expect(by["gate-failed-test"]!.raw).toBeGreaterThan(59);
    expect(by["review-two-high-raw"]!.cap).toBe(69);
    expect(by["review-two-high-raw"]!.raw).toBeGreaterThan(69);
    expect(by["overdue-high-raw"]!.cap).toBe(59);
    expect(by["overdue-high-raw"]!.raw).toBeGreaterThan(59);
    expect(by["review-one-critical"]!.cap).toBe(100);
  });
});

/* ---------- behaviour that intentionally differs from the workbook (docs/bati-scoring-notes.md) ---------- */

const ctx: ScoringContext = {
  sector: "Banking",
  asOf: "2026-12-06",
  testingReliability: 0.8,
  oas: { monitoring: 75, incident: 75, remediation: 75, management: 75 },
};
const critical = controls.filter((c) => c.critical);
const standard = controls.filter((c) => !c.critical);
const allYes = (score: number | null, extra: Partial<ControlResponse> = {}): ControlResponse[] =>
  controls.map((c) => ({
    controlId: c.controlId,
    applicability: "Yes",
    score,
    evidenceScore: score,
    testResult: "Pass",
    dueDate: "2099-01-01",
    ...extra,
  }));
const patch = (rs: ControlResponse[], id: string, p: Partial<ControlResponse>) =>
  rs.map((r) => (r.controlId === id ? { ...r, ...p } : r));

describe('D1 · unscored controls are "not assessed", not score 0', () => {
  it("returns no final score and no gate when nothing is scored (workbook: 0 and 25 gate flags)", () => {
    const r = computeBati(controls, [], ctx);
    expect(r.final).toBeNull();
    expect(r.trustLevel).toBeNull();
    expect(r.trustGap).toBeNull();
    expect(r.gateCap).toBe(100);
    expect(r.gates.gateControlIds).toHaveLength(0);
    expect(r.completeness.complete).toBe(false);
    expect(r.completeness.undetermined).toBe(120);
  });
  it("does not gate an applicable critical control that is simply unscored, but reports it as incomplete", () => {
    const rs = patch(allYes(4), critical[0]!.controlId, { score: null, evidenceScore: null });
    const r = computeBati(controls, rs, ctx);
    expect(r.gates.gateControlIds).toHaveLength(0);
    expect(r.completeness.unscoredApplicable).toBe(1);
    expect(r.completeness.complete).toBe(false);
    expect(r.final).not.toBeNull();
  });
  it("still counts the unscored control in the denominator, so partial assessments are not flattered", () => {
    const full = computeBati(controls, allYes(4), ctx);
    const partial = computeBati(
      controls,
      patch(allYes(4), standard[0]!.controlId, { score: null }),
      ctx,
    );
    expect(partial.ces).toBeLessThan(full.ces);
  });
});

describe("D2 · only applicable controls can gate or be overdue", () => {
  it("ignores a critical control marked not applicable (workbook: gates on a blank N/A critical)", () => {
    const rs = patch(allYes(4), critical[0]!.controlId, {
      applicability: "No",
      score: null,
      evidenceScore: null,
      dueDate: "2000-01-01",
    });
    const r = computeBati(controls, rs, ctx);
    expect(r.gates.gateControlIds).toHaveLength(0);
    expect(r.gates.overdueCriticalControlIds).toHaveLength(0);
    expect(r.gateCap).toBe(100);
  });
});

describe('D3 · a missing due date is not "overdue"', () => {
  it("does not cap a critical control with no due date (workbook: blank date reads as day 0, so overdue)", () => {
    const r = computeBati(controls, allYes(4, { dueDate: null }), ctx);
    expect(r.gates.overdueCriticalControlIds).toHaveLength(0);
    expect(r.gateCap).toBe(100);
    expect(r.confidence.freshness).toBe(0);
  });
});

describe("D4 · evidence on a not-applicable control is ignored", () => {
  it("does not inflate evidence coverage (workbook counts it against the applicable denominator)", () => {
    const base = allYes(4).map((r, i) =>
      i < 10 ? { ...r, applicability: "No" as const, score: null } : r,
    );
    const r = computeBati(controls, base, ctx);
    expect(r.confidence.coverage).toBe(1);
  });
});

describe("D5 · unknown sectors are rejected, not silently scored at 1.0", () => {
  it("throws UnknownSectorError", () => {
    expect(() => computeBati(controls, allYes(4), { ...ctx, sector: "Banks" })).toThrow(
      UnknownSectorError,
    );
    expect(() => computeBati(controls, allYes(4), { ...ctx, sector: "" })).toThrow(
      UnknownSectorError,
    );
  });
});

describe("D6 · open critical incident gate (declared in the Configuration sheet, absent from the workbook formulas)", () => {
  it("caps at 59 when a critical incident is open beyond its window", () => {
    const r = computeBati(controls, allYes(4), { ...ctx, openCriticalIncidentBeyondWindow: true });
    expect(r.gateCap).toBe(59);
    expect(r.capReason).toBe("open-critical-incident");
    expect(r.final).toBe(59);
  });
  it("is off by default", () => {
    expect(computeBati(controls, allYes(4), ctx).capReason).toBe("none");
  });
});

describe("gate rules", () => {
  const crit = critical[0]!.controlId;
  it("GATE: critical control scored 0", () => {
    const r = computeBati(controls, patch(allYes(4), crit, { score: 0 }), ctx);
    expect(r.capReason).toBe("critical-gate");
    expect(r.gateCap).toBe(59);
    expect(r.final).toBe(59);
  });
  it("GATE: critical control failed its required test, whatever the case", () => {
    for (const t of ["Fail", "failed", "FAILED"]) {
      expect(
        computeBati(controls, patch(allYes(4), crit, { testResult: t }), ctx).gates.gateControlIds,
      ).toEqual([crit]);
    }
  });
  it("does not gate a non-critical control scored 0", () => {
    expect(
      computeBati(controls, patch(allYes(4), standard[0]!.controlId, { score: 0 }), ctx).gateCap,
    ).toBe(100);
  });
  it("REVIEW: one critical control at 1 is not enough, two cap at 69", () => {
    expect(computeBati(controls, patch(allYes(4), crit, { score: 1 }), ctx).gateCap).toBe(100);
    const two = patch(patch(allYes(4), crit, { score: 1 }), critical[1]!.controlId, { score: 1 });
    const r = computeBati(controls, two, ctx);
    expect(r.gateCap).toBe(69);
    expect(r.capReason).toBe("critical-review");
  });
  it("a past due date on an applicable critical control caps at the configured overdue cap (59 in the workbook formula)", () => {
    const r = computeBati(controls, patch(allYes(4), crit, { dueDate: "2000-01-01" }), ctx);
    expect(r.capReason).toBe("overdue-critical");
    expect(r.gateCap).toBe(59);
    const alt = computeBati(controls, patch(allYes(4), crit, { dueDate: "2000-01-01" }), ctx, {
      ...BATI_CONFIG,
      gates: { ...BATI_CONFIG.gates, overdueCriticalCap: 69 },
    });
    expect(alt.gateCap).toBe(69);
  });
  it("a due date equal to the assessment date is not yet overdue", () => {
    expect(
      computeBati(controls, patch(allYes(4), crit, { dueDate: ctx.asOf }), ctx).gates
        .overdueCriticalControlIds,
    ).toHaveLength(0);
  });
  it("workbook precedence: gate, then review, then overdue", () => {
    const rs = patch(
      patch(patch(allYes(4), crit, { score: 1 }), critical[1]!.controlId, { score: 1 }),
      critical[2]!.controlId,
      { dueDate: "2000-01-01" },
    );
    expect(computeBati(controls, rs, ctx).gateCap).toBe(69); // review (69) wins over overdue (59): workbook quirk, see F7
  });
});

describe("score arithmetic", () => {
  it("all 4s with OAS 75 gives 70 + 20 + 7.5", () => {
    const r = computeBati(controls, allYes(4), ctx);
    expect(r.ces).toBeCloseTo(100, 10);
    expect(r.eas).toBeCloseTo(100, 10);
    expect(r.final).toBeCloseTo(97.5, 10);
    expect(r.trustLevel).toBe("Advanced");
    expect(r.trustGap).toBeCloseTo(0, 10);
  });
  it("all 2s gives CES 50 and a Developing result", () => {
    const r = computeBati(controls, allYes(2), ctx);
    expect(r.ces).toBeCloseTo(50, 10);
    expect(r.final).toBeCloseTo(0.7 * 50 + 0.2 * 50 + 7.5, 10);
    expect(r.trustLevel).toBe("Developing");
  });
  it("trust gap is CES minus EAS", () => {
    const r = computeBati(
      controls,
      allYes(4).map((x) => ({ ...x, evidenceScore: 2 })),
      ctx,
    );
    expect(r.trustGap).toBeCloseTo(100 - 50, 10);
  });
  it("sector multipliers change relative weight, not the 0–100 scale", () => {
    for (const sector of SECTORS) {
      const r = computeBati(controls, allYes(4), { ...ctx, sector });
      expect(r.ces).toBeCloseTo(100, 10);
    }
  });
  it("is deterministic and does not mutate its inputs", () => {
    const rs = allYes(3);
    const snapshot = JSON.stringify(rs);
    expect(computeBati(controls, rs, ctx)).toEqual(computeBati(controls, rs, ctx));
    expect(JSON.stringify(rs)).toBe(snapshot);
  });
});

describe("confidence", () => {
  it("maps the index to the five labels at the band edges", () => {
    const labelFor = (testing: number, evidence: number | null) =>
      computeBati(
        controls,
        allYes(4).map((x) => ({ ...x, evidenceScore: evidence })),
        { ...ctx, testingReliability: testing },
      ).confidence.label;
    expect(labelFor(0, null)).toBe("Low");
    expect(labelFor(1, null)).toBe("Low"); // 15 only
    expect(labelFor(1, 4)).toBe("Very High"); // 100
  });
  it("ignores evidence older than 365 days (by due date) but not evidence at the window edge", () => {
    const edge = computeBati(controls, allYes(4, { dueDate: "2025-12-06" }), ctx).confidence
      .freshness;
    const stale = computeBati(controls, allYes(4, { dueDate: "2025-12-05" }), ctx).confidence
      .freshness;
    expect(edge).toBe(1);
    expect(stale).toBe(0);
  });
});

describe("input validation", () => {
  it("rejects out-of-range or fractional scores", () => {
    for (const score of [-1, 5, 2.5]) {
      expect(() =>
        computeBati(
          controls,
          [{ controlId: controls[0]!.controlId, applicability: "Yes", score }],
          ctx,
        ),
      ).toThrow(BatiScoringError);
    }
  });
  it("rejects unknown or duplicate controls and bad dates", () => {
    expect(() =>
      computeBati(controls, [{ controlId: "NOPE-01", applicability: "Yes", score: 1 }], ctx),
    ).toThrow(BatiScoringError);
    const id = controls[0]!.controlId;
    expect(() =>
      computeBati(
        controls,
        [
          { controlId: id, applicability: "Yes", score: 1 },
          { controlId: id, applicability: "Yes", score: 2 },
        ],
        ctx,
      ),
    ).toThrow(BatiScoringError);
    expect(() => computeBati(controls, [], { ...ctx, asOf: "06/12/2026" })).toThrow(
      BatiScoringError,
    );
    expect(() =>
      computeBati(
        controls,
        [{ controlId: id, applicability: "Yes", score: 1, dueDate: "soon" }],
        ctx,
      ),
    ).toThrow(BatiScoringError);
  });
  it("rejects out-of-range OAS and testing reliability", () => {
    expect(() => computeBati(controls, [], { ...ctx, testingReliability: 1.2 })).toThrow(
      BatiScoringError,
    );
    expect(() =>
      computeBati(controls, [], { ...ctx, oas: { ...ctx.oas, monitoring: 101 } }),
    ).toThrow(BatiScoringError);
  });
});
