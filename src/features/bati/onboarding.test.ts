import { describe, expect, it } from "vitest";
import { organisationInput, signupInput } from "./onboarding";
describe("Self-service organisation creation", () => {
  it("accepts organisation name, sector and country", () => {
    expect(
      organisationInput.parse({
        requestId: "d0000000-0000-4000-8000-000000000001",
        name: "  Acacia Finance  ",
        sector: "Banking",
        country: "Kenya",
      }),
    ).toEqual({
      requestId: "d0000000-0000-4000-8000-000000000001",
      name: "Acacia Finance",
      sector: "Banking",
      country: "Kenya",
    });
  });
  it("rejects unlisted free-text sectors", () => {
    expect(
      organisationInput.safeParse({
        requestId: "d0000000-0000-4000-8000-000000000001",
        name: "Acacia Finance",
        sector: "Insurance",
        country: "Kenya",
      }).success,
    ).toBe(false);
  });
  it("requires organisation details", () => {
    expect(
      organisationInput.safeParse({
        requestId: "d0000000-0000-4000-8000-000000000001",
        name: "",
        sector: "",
        country: "",
      }).success,
    ).toBe(false);
  });
  it("does not accept caller-selected roles or membership", () => {
    const data = organisationInput.parse({
      requestId: "d0000000-0000-4000-8000-000000000001",
      name: "Acacia Finance",
      sector: "Banking",
      country: "Kenya",
      role: "super_admin",
      userId: "another-user",
    });
    expect(data).not.toHaveProperty("role");
    expect(data).not.toHaveProperty("userId");
  });
});
describe("Account registration", () => {
  const values = {
    displayName: "Alex Morgan",
    email: "alex@example.com",
    password: "a-safe-password",
    confirmPassword: "a-safe-password",
  };
  it("accepts profile details and matching passwords", () =>
    expect(signupInput.safeParse(values).success).toBe(true));
  it("rejects mismatched passwords", () =>
    expect(
      signupInput.safeParse({ ...values, confirmPassword: "a-different-password" }).success,
    ).toBe(false));
});
