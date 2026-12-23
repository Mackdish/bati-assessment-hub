import { describe, expect, it } from "vitest";
import { landingFor } from "./landing";

describe("landingFor", () => {
  it("sends organisation members without a platform role to the client workspace", () => {
    expect(landingFor([], 3)).toEqual({ kind: "workspace", role: "client" });
  });
  it("uses the platform role when there is one", () => {
    expect(landingFor(["super_admin", "assessor"], 0)).toEqual({
      kind: "workspace",
      role: "admin",
    });
    expect(landingFor(["assessor"], 1)).toEqual({ kind: "workspace", role: "assessor" });
  });
  it("asks only brand-new users to create an organisation", () => {
    expect(landingFor([], 0)).toEqual({ kind: "create-organisation" });
  });
});
