import { describe, expect, it } from "vitest";
import { SECTORS, sectorSchema } from "./scoring-config";

describe("BATI sector catalogue", () => {
  it("exposes only the approved sectors", () => {
    expect(SECTORS).toEqual([
      "Banking",
      "PSP",
      "DCP / Digital Lending",
      "MFI",
      "InsurTech",
      "FinTech",
      "Enterprise",
    ]);
  });

  it("accepts every approved sector", () => {
    for (const sector of SECTORS) expect(sectorSchema.safeParse(sector).success).toBe(true);
  });

  it("rejects legacy, free-text and review-only values for new records", () => {
    for (const sector of [
      "Insurance",
      "Payments",
      "Technology",
      "Other",
      "Needs review",
      "random",
    ]) {
      expect(sectorSchema.safeParse(sector).success).toBe(false);
    }
  });
});
