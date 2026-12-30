import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const calls: any[] = [];
vi.mock("@tanstack/react-start", async (orig) => ({
  ...(await orig<any>()),
  useServerFn: () => async (input: any) => {
    calls.push(input.data);
    return null;
  },
}));

import { RECOMPUTE_DELAY_MS, useLiveScore } from "./scoring-bar";

const assessment = { id: "a1", latest_score_run_id: "r1" } as any;
function data(revision: number, final = 62.1, runId = "r1") {
  return {
    evaluations: [{ assessment_id: "a1", control_id: "c1", revision }],
    scoreRuns: [{ id: runId, final_score: final, trust_level: "Controlled" }],
  } as any;
}
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe("live BATI score", () => {
  beforeEach(() => {
    calls.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("recalculates once, shortly after answers stop changing", async () => {
    const { result, rerender } = renderHook(({ d, a }) => useLiveScore(d, a, true), {
      wrapper,
      initialProps: { d: data(1), a: assessment },
    });
    expect(result.current.score).toBe(62.1);
    rerender({ d: data(2), a: assessment });
    expect(result.current.state).toBe("updating");
    await act(async () => vi.advanceTimersByTime(RECOMPUTE_DELAY_MS / 2));
    rerender({ d: data(3), a: assessment });
    await act(async () => vi.advanceTimersByTime(RECOMPUTE_DELAY_MS / 2));
    expect(calls).toEqual([]);
    await act(async () => vi.advanceTimersByTime(RECOMPUTE_DELAY_MS));
    expect(calls).toEqual([{ assessment_id: "a1" }]);
    expect(result.current.state).toBe("idle");
    rerender({ d: data(3, 63.5, "r2"), a: { ...assessment, latest_score_run_id: "r2" } });
    expect(result.current.score).toBe(63.5);
    expect(result.current.change).toBe("+1.40");
  });

  it("does nothing on a read-only view", async () => {
    const { rerender } = renderHook(({ d }) => useLiveScore(d, assessment, false), {
      wrapper,
      initialProps: { d: data(1) },
    });
    rerender({ d: data(2) });
    await act(async () => vi.advanceTimersByTime(RECOMPUTE_DELAY_MS * 2));
    expect(calls).toEqual([]);
  });
});
