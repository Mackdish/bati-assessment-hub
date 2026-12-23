import { describe, expect, it } from "vitest";
import { passwordProblem } from "./set-password-form";

describe("passwordProblem", () => {
  it("requires at least 10 characters", () => {
    expect(passwordProblem("short", "short")).toMatch(/10 characters/);
  });
  it("requires both entries to match", () => {
    expect(passwordProblem("long-enough-1", "long-enough-2")).toMatch(/do not match/);
  });
  it("accepts a valid password", () => {
    expect(passwordProblem("long-enough-1", "long-enough-1")).toBe("");
  });
});
