import { describe, expect, it } from "vitest";
import { dashboardRoleForPlatformRole, parseInvitationLink } from "./routing";

const id = "4f1c2a9e-8d3b-4c6e-9a1f-2b7d5e0c3a84";

describe("parseInvitationLink", () => {
  it("treats links without a kind as organisation invitations (existing emails)", () => {
    expect(parseInvitationLink(`?invitation=${id}`)).toEqual({
      kind: "organisation",
      invitationId: id,
    });
  });

  it("recognises platform invitation links", () => {
    expect(parseInvitationLink(`?invitation=${id}&kind=platform`)).toEqual({
      kind: "platform",
      invitationId: id,
    });
  });

  it("rejects missing or malformed invitation ids", () => {
    expect(parseInvitationLink("")).toEqual({ kind: "invalid" });
    expect(parseInvitationLink("?kind=platform")).toEqual({ kind: "invalid" });
    expect(parseInvitationLink("?invitation=not-a-uuid")).toEqual({ kind: "invalid" });
  });
});

describe("dashboardRoleForPlatformRole", () => {
  it("maps platform roles to dashboard routes", () => {
    expect(dashboardRoleForPlatformRole("super_admin")).toBe("admin");
    expect(dashboardRoleForPlatformRole("assessor")).toBe("assessor");
    expect(dashboardRoleForPlatformRole("client")).toBe("client");
  });
});
