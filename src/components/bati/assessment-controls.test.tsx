import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { demoWorkspaceForRole } from "@/features/assessments/demo";

const saved: any[] = [];
vi.mock("@tanstack/react-start", async (orig) => ({
  ...(await orig<any>()),
  useServerFn: () => async (input: any) => {
    saved.push(input.data);
    return { ...input.data, id: "saved", revision: (input.data.expected_revision ?? 0) + 1 };
  },
}));
vi.mock("./layout", () => ({ AppLayout: ({ children }: any) => <div>{children}</div> }));
vi.mock("./scoring-panel", () => ({ AssessmentScoringPanel: () => null }));
vi.mock("./evaluation-import", () => ({ EvaluationImport: () => null }));
vi.mock("./next-step-banner", () => ({ NextStepBanner: () => null }));

import { AssessmentControls } from "./assessment-controls";

function setup() {
  const base = demoWorkspaceForRole("admin") as any;
  const assessment = {
    ...base.assessments[0],
    lifecycle_status: "In Progress",
    paused: false,
    is_demo: false,
  };
  const data = {
    ...base,
    userId: "me",
    roles: [{ user_id: "me", role: "super_admin" }],
    assessments: [assessment],
    // Two controls already scored, the rest outstanding.
    evaluations: base.controls
      .filter((c: any) => c.methodology_version_id === assessment.methodology_version_id)
      .slice(0, 2)
      .map((c: any, i: number) => ({
        id: `e${i}`,
        assessment_id: assessment.id,
        control_id: c.id,
        applicability: "Yes",
        score: 3,
        revision: 1,
        finding_severity: "None",
        test_result: "Pass",
        control_owner: "",
        due_date: null,
        evidence_id: null,
        assessor_notes: "",
      })),
    evidenceRecords: [],
    registerLinks: [],
  };
  const root = createRootRoute();
  const page = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => (
      <AssessmentControls data={data} assessment={assessment} role="admin" demo={false} />
    ),
  });
  const router = createRouter({
    routeTree: root.addChildren([page]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  const client = new QueryClient();
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const ordered = data.controls
    .filter((c: any) => c.methodology_version_id === assessment.methodology_version_id)
    .map((c: any) => c.control_id);
  return { ordered };
}

const heading = () => document.querySelector(".panel-header h2, .panel-header h3")?.textContent;

describe("controls page scoring flow", () => {
  it("opens on the first unscored control and scores with the keyboard", async () => {
    const { ordered } = setup();
    await waitFor(() => expect(screen.getByText(/Keyboard:/)).toBeInTheDocument());
    expect(heading()).toBe(ordered[2]);

    await act(async () => {
      fireEvent.keyDown(window, { key: "3" });
    });
    expect((screen.getByLabelText("Control score") as HTMLSelectElement).value).toBe("3");
    expect((screen.getByLabelText("Applicability") as HTMLSelectElement).value).toBe("Yes");

    // Next unscored saves the current control first, then moves on.
    await act(async () => {
      fireEvent.keyDown(window, { key: "u" });
    });
    await waitFor(() => expect(heading()).toBe(ordered[3]));
    expect(saved.at(-1)).toMatchObject({ score: 3, applicability: "Yes" });

    await act(async () => {
      fireEvent.keyDown(window, { key: "x" });
    });
    expect((screen.getByLabelText("Applicability") as HTMLSelectElement).value).toBe("No");

    await act(async () => {
      fireEvent.keyDown(window, { key: "ArrowLeft" });
    });
    await waitFor(() => expect(heading()).toBe(ordered[2]));
  });

  it("ignores score keys while typing in a field", async () => {
    setup();
    await waitFor(() => expect(screen.getByText(/Keyboard:/)).toBeInTheDocument());
    const notes = screen.getByLabelText("Assessor notes");
    await act(async () => {
      fireEvent.keyDown(notes, { key: "2" });
    });
    expect((screen.getByLabelText("Control score") as HTMLSelectElement).value).toBe("");
  });

  it("filters to outstanding controls", async () => {
    const { ordered } = setup();
    await waitFor(() => expect(screen.getByText(/Keyboard:/)).toBeInTheDocument());
    fireEvent.change(screen.getByLabelText("Show"), { target: { value: "outstanding" } });
    expect(screen.getByText(`${ordered.length - 2} controls`)).toBeInTheDocument();
  });
});
