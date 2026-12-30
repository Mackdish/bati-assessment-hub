import { describe, expect, it } from "vitest";
import { answersSignature, scoreChange, serviceProgress } from "./scoring-bar";

describe("scoring bar", () => {
  const services = [
    { id: "s1", code: "AI-REG", name: "Regulation" },
    { id: "s2", code: "AI-CYB", name: "Cyber" },
  ];
  const controls = [
    { id: "c1", service_id: "s1" },
    { id: "c2", service_id: "s1" },
    { id: "c3", service_id: "s2" },
  ];

  it("counts resolved controls per service", () => {
    const rows = serviceProgress(
      services,
      controls as any,
      [
        { control_id: "c1", applicability: "Yes", score: 3 },
        { control_id: "c3", applicability: "No" },
      ] as any,
    );
    expect(rows.map((r) => [r.code, r.assessed, r.total, r.done])).toEqual([
      ["AI-REG", 1, 2, false],
      ["AI-CYB", 1, 1, true],
    ]);
  });

  it("notices any change to a saved answer", () => {
    const a = answersSignature([{ control_id: "c1", revision: 1 }]);
    expect(answersSignature([{ control_id: "c1", revision: 1 }])).toBe(a);
    expect(answersSignature([{ control_id: "c1", revision: 2 }])).not.toBe(a);
  });

  it("describes how the score moved", () => {
    expect(scoreChange(62.1, 63.5)).toBe("+1.40");
    expect(scoreChange(63.5, 63.25)).toBe("−0.25");
    expect(scoreChange(63.5, 63.5)).toBe("no change");
    expect(scoreChange(null, 63.5)).toBe("");
  });
});
