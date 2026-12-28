import { render } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { demoWorkspaceForRole } from "@/features/assessments/demo";
import { AssessmentScoringPanel } from "./scoring-panel";

vi.mock("@tanstack/react-start", async (orig) => ({
  ...((await orig()) as object),
  useServerFn: () => vi.fn(),
}));
vi.mock("recharts", () => ({
  Bar: () => null,
  BarChart: () => null,
  CartesianGrid: () => null,
  ResponsiveContainer: () => null,
  Tooltip: () => null,
  XAxis: () => null,
  YAxis: () => null,
}));

function renderPanel(collapsible: boolean) {
  const data = demoWorkspaceForRole("admin") as any;
  const assessment = { ...data.assessments[0], lifecycle_status: "In Progress" };
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AssessmentScoringPanel
        data={data}
        assessment={assessment}
        role="admin"
        canEdit
        collapsible={collapsible}
      />
    </QueryClientProvider>,
  );
}

describe("scoring panel layout", () => {
  it("folds to a summary line on the controls page", () => {
    renderPanel(true);
    const panel = document.querySelector("#results") as HTMLDetailsElement;
    expect(panel.tagName).toBe("DETAILS");
    expect(panel.open).toBe(false);
    expect(panel.querySelector("summary")?.textContent).toMatch(
      /Score and release.*click to expand/,
    );
  });
  it("stays open on the results page", () => {
    renderPanel(false);
    expect((document.querySelector("#results") as HTMLElement).tagName).toBe("SECTION");
  });
});
