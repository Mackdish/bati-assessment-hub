import { describe, expect, it } from "vitest";
import { chunk, drainWithinBudget, mapWithConcurrency, mergeScoreRuns, readPages } from "./loading";

function pagedSource(total: number) {
  const calls: Array<[number, number]> = [];
  const read = (from: number, to: number) => {
    calls.push([from, to]);
    const data = Array.from(
      { length: Math.max(0, Math.min(to, total - 1) - from + 1) },
      (_, i) => from + i,
    );
    return Promise.resolve({ data, error: null });
  };
  return { read, calls };
}

describe("readPages", () => {
  it("reads every page when uncapped", async () => {
    const { read, calls } = pagedSource(2500);
    expect(await readPages(read)).toHaveLength(2500);
    expect(calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });
  it("stops at the row cap without over-fetching", async () => {
    const { read, calls } = pagedSource(10_000);
    const rows = await readPages(read, 1500);
    expect(rows).toHaveLength(1500);
    expect(calls).toEqual([
      [0, 999],
      [1000, 1499],
    ]);
  });
  it("surfaces query errors", async () => {
    await expect(
      readPages(() => Promise.resolve({ data: null, error: { message: "boom" } })),
    ).rejects.toThrow("boom");
  });
});

describe("mapWithConcurrency", () => {
  it("keeps order and never exceeds the limit", async () => {
    let inFlight = 0,
      peak = 0;
    const out = await mapWithConcurrency([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 4, async (n) => {
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return n * 2;
    });
    expect(out).toEqual([2, 4, 6, 8, 10, 12, 14, 16, 18, 20]);
    expect(peak).toBeLessThanOrEqual(4);
  });
  it("handles an empty list", async () => {
    expect(await mapWithConcurrency([], 4, async () => 1)).toEqual([]);
  });
});

describe("score runs and queue", () => {
  it("replaces summaries with full current runs, newest first", () => {
    const merged = mergeScoreRuns(
      [
        { id: "a", computed_at: "2026-01-01" },
        { id: "b", computed_at: "2026-02-01" },
      ],
      [{ id: "a", computed_at: "2026-01-01", service_scores: [1] } as any],
    );
    expect(merged.map((r) => r.id)).toEqual(["b", "a"]);
    expect((merged[1] as any).service_scores).toEqual([1]);
  });
  it("chunks ids", () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });
  it("drains at most the item limit and keeps going after a failure", async () => {
    const seen: number[] = [];
    const processed = await drainWithinBudget(
      [1, 2, 3, 4, 5],
      async (n) => {
        seen.push(n);
        if (n === 2) throw new Error("fails");
      },
      { maxItems: 3, budgetMs: 10_000 },
    );
    expect(processed).toBe(3);
    expect(seen).toEqual([1, 2, 3]);
  });
  it("stops when the time budget is spent", async () => {
    let clock = 0;
    const processed = await drainWithinBudget(
      [1, 2, 3],
      async () => {
        clock += 3000;
      },
      { maxItems: 3, budgetMs: 4000, now: () => clock },
    );
    expect(processed).toBe(2);
  });
});
