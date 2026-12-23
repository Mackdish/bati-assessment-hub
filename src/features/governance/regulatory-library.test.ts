import { describe, expect, it } from "vitest";
import { BATI_REGULATORY_LIBRARY } from "./regulatory-library";
import methodology from "@/features/assessments/methodology.json";

describe("BATI regulatory library", () => {
  it("has the workbook's eleven mappings with unique references", () => {
    expect(BATI_REGULATORY_LIBRARY).toHaveLength(11);
    expect(new Set(BATI_REGULATORY_LIBRARY.map((r) => r.reference)).size).toBe(11);
  });

  it("maps every entry to a control in the methodology", () => {
    const codes = new Set(methodology.controls.map((c) => c.control_id));
    for (const entry of BATI_REGULATORY_LIBRARY) expect(codes.has(entry.control_code)).toBe(true);
  });
});
