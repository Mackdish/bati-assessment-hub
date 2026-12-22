import { describe, expect, it } from "vitest";
import { resolveSuggestions } from "./mapper";
const controls = [
  { control_id: "INC-01", requirement: "r1", control_area: "a1" },
  { control_id: "AI-CYB-02", requirement: "r2", control_area: "a2" },
];
describe("resolveSuggestions", () => {
  it("drops control codes that are not in the BATI catalogue and duplicates", () => {
    const out = resolveSuggestions(
      {
        suggestions: [
          { control_id: "INC-01", relevance: "High", explanation: "x" },
          { control_id: "FAKE-99", relevance: "Low", explanation: "y" },
          { control_id: "INC-01", relevance: "Low", explanation: "z" },
        ],
      },
      controls,
    );
    expect(out.map((s) => s.control_id)).toEqual(["INC-01"]);
    expect(out[0]?.requirement).toBe("r1");
  });
  it("returns nothing for malformed model output", () => {
    expect(resolveSuggestions({ foo: 1 }, controls)).toEqual([]);
  });
});
