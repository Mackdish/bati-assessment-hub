import { describe, expect, it } from "vitest";
import { mergeHistory } from "./history";

describe("mergeHistory", () => {
  it("orders issued and entered results by date and drops duplicates of issued ones", () => {
    const points = mergeHistory(
      [{ reference: "BATI-2026-A", date: "2026-12-22", score: 77.3 }],
      [
        {
          assessment_reference: "BATI-2025-OLD",
          assessment_date: "2025-06-30",
          bati_score: "70.10",
        },
        { assessment_reference: "bati-2026-a", assessment_date: "2026-12-22", bati_score: 60 },
      ],
    );
    expect(points).toEqual([
      { date: "2025-06-30", reference: "BATI-2025-OLD", score: 70.1, source: "Entered" },
      { date: "2026-12-22", reference: "BATI-2026-A", score: 77.3, source: "Issued" },
    ]);
  });
});
