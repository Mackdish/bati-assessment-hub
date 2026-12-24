import { describe, expect, it } from "vitest";
import { inView, nextUnresolved, shortcutFor } from "./scoring-flow";

const controls = [{ id: "a" }, { id: "b", critical: true }, { id: "c" }, { id: "d" }];
const evaluations = [
  { control_id: "a", applicability: "Yes", score: 3, evidence_id: "e1" },
  { control_id: "b", applicability: "Yes", score: null, finding_severity: "Critical" },
  { control_id: "c", applicability: "No", score: null },
  { control_id: "d", applicability: "Yes", score: 2 },
];

describe("scoring flow", () => {
  it("finds the next unscored control, wrapping round", () => {
    expect(nextUnresolved(controls, evaluations, "c")).toBe("b");
    expect(nextUnresolved(controls, evaluations, "a")).toBe("b");
    expect(nextUnresolved(controls, evaluations, "b")).toBeNull();
    expect(nextUnresolved(controls, [], undefined)).toBe("a");
  });

  it("filters controls by view", () => {
    const pick = (view: any, evidenced = new Set<string>()) =>
      controls
        .filter((c) =>
          inView(
            view,
            c,
            evaluations.find((e) => e.control_id === c.id),
            evidenced,
          ),
        )
        .map((c) => c.id);
    expect(pick("outstanding")).toEqual(["b"]);
    expect(pick("missing-evidence")).toEqual(["b", "d"]);
    expect(pick("missing-evidence", new Set(["d"]))).toEqual(["b"]);
    expect(pick("critical")).toEqual(["b"]);
    expect(pick("findings")).toEqual(["b"]);
  });

  it("maps keys to actions, but not while typing", () => {
    expect(shortcutFor({ key: "3" })).toEqual({ type: "score", score: 3 });
    expect(shortcutFor({ key: "5" })).toBeNull();
    expect(shortcutFor({ key: "x" })).toEqual({ type: "not-applicable" });
    expect(shortcutFor({ key: "ArrowRight" })).toEqual({ type: "next" });
    expect(shortcutFor({ key: "u" })).toEqual({ type: "next-unscored" });
    expect(shortcutFor({ key: "3", targetTag: "textarea" })).toBeNull();
    expect(shortcutFor({ key: "3", targetEditable: true })).toBeNull();
    expect(shortcutFor({ key: "s", ctrlKey: true, targetTag: "INPUT" })).toEqual({ type: "save" });
    expect(shortcutFor({ key: "3", ctrlKey: true })).toBeNull();
  });
});
