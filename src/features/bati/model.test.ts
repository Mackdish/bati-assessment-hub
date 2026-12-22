import { describe, it, expect } from "vitest";
import { batiScore, trustLevel, roleCanAccess, dashboardForRole } from "./model";
describe("BATI methodology", () => {
  it("uses CES 70%, EAS 20% and OAS 10%", () => {
    expect(batiScore(100, 0, 0)).toBe(70);
    expect(batiScore(0, 100, 0)).toBe(20);
    expect(batiScore(0, 0, 100)).toBe(10);
    expect(batiScore(78, 82, 72)).toBe(78.2);
  });
  it("maps 0–39 to Nascent", () => {
    expect(trustLevel(0)).toBe("Nascent");
    expect(trustLevel(39)).toBe("Nascent");
  });
  it("maps 40–59 to Developing", () => {
    expect(trustLevel(40)).toBe("Developing");
    expect(trustLevel(59)).toBe("Developing");
  });
  it("maps 60–74 to Controlled", () => {
    expect(trustLevel(60)).toBe("Controlled");
    expect(trustLevel(74)).toBe("Controlled");
  });
  it("maps 75–89 to Managed", () => {
    expect(trustLevel(75)).toBe("Managed");
    expect(trustLevel(89)).toBe("Managed");
  });
  it("maps 90–100 to Advanced", () => {
    expect(trustLevel(90)).toBe("Advanced");
    expect(trustLevel(100)).toBe("Advanced");
  });
  it("denies client access to administrator and assessor dashboards", () => {
    expect(roleCanAccess(["client"], "admin")).toBe(false);
    expect(roleCanAccess(["client"], "assessor")).toBe(false);
    expect(roleCanAccess(["client"], "client")).toBe(true);
  });
  it("denies assessor access to administrator dashboard", () => {
    expect(roleCanAccess(["assessor"], "admin")).toBe(false);
    expect(roleCanAccess(["assessor"], "assessor")).toBe(true);
  });
  it("allows organisation administrators into the client workspace without platform admin access", () => {
    expect(roleCanAccess(["org_admin"], "client")).toBe(true);
    expect(roleCanAccess(["org_admin"], "admin")).toBe(false);
    expect(roleCanAccess(["org_admin"], "assessor")).toBe(false);
  });
  it.each([
    "viewer",
    "independent_reviewer",
    "management_attestor",
    "board_committee",
    "custom-role",
  ])("lets an invited %s reach the client workspace without a redirect loop", (role) => {
    const target = dashboardForRole([role]);
    expect(target).toBe("client");
    expect(roleCanAccess([role], target)).toBe(true);
    expect(roleCanAccess([role], "admin")).toBe(false);
    expect(roleCanAccess([role], "assessor")).toBe(false);
  });
  it("always redirects to a dashboard the user can access", () => {
    for (const roles of [
      ["super_admin"],
      ["assessor"],
      ["client"],
      ["org_admin"],
      ["assessor", "viewer"],
      ["viewer"],
    ]) {
      expect(roleCanAccess(roles, dashboardForRole(roles))).toBe(true);
    }
  });
});
