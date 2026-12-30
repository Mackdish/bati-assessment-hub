import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
vi.mock("./next-step-banner", () => ({ NextStepBanner: () => null }));

import { AssessmentControls } from "./assessment-controls";

function setup(layout: "table" | "form" | "guided" = "form", copied = false) {
  localStorage.setItem("bati-controls-layout", layout);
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
        needs_confirmation: copied,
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

/** Direct lookup by accessible label; Testing Library's label search is slow on a 120-row table. */
const cell = (label: string) => {
  const el = document.querySelector<HTMLElement>(`[aria-label="${label}"]`);
  if (!el) throw new Error(`No element labelled ${label}`);
  return el;
};

const heading = () => document.querySelector(".panel-header h2, .panel-header h3")?.textContent;

describe("controls page scoring flow", () => {
  it("opens on the first unscored control and scores with the keyboard", async () => {
    const { ordered } = setup();
    await waitFor(() => expect(screen.getByText(/Keyboard:/)).toBeInTheDocument());
    expect(heading()).toBe(ordered[2]);

    // The keyboard listener is attached after the first paint; retry until it is.
    await waitFor(() => {
      fireEvent.keyDown(window, { key: "3" });
      expect((screen.getByLabelText("Control score") as HTMLSelectElement).value).toBe("3");
    });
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

  it("scores controls in the table, row by row", { timeout: 15000 }, async () => {
    saved.length = 0;
    const { ordered } = setup("table");
    await waitFor(() =>
      expect(screen.getByRole("region", { name: /Control input table/i })).toBeInTheDocument(),
    );
    const third = ordered[2];
    const score = cell(`${third} score`) as HTMLSelectElement;
    // Not decided yet: the score cell is locked until the control is applicable.
    expect(score.disabled).toBe(true);
    fireEvent.change(cell(`${third} applicable`), { target: { value: "Yes" } });
    fireEvent.change(cell(`${third} score`), { target: { value: "2" } });
    fireEvent.change(cell(`${third} owner`), { target: { value: "Risk team" } });
    await waitFor(
      () =>
        expect(saved.at(-1)).toMatchObject({
          control_id: expect.any(String),
          applicability: "Yes",
          score: 2,
          control_owner: "Risk team",
        }),
      { timeout: 3000 },
    );
    await waitFor(() => expect(screen.getByText("All changes saved")).toBeInTheDocument());

    // Marking a control not applicable clears its score.
    fireEvent.change(cell(`${third} applicable`), { target: { value: "No" } });
    expect((cell(`${third} score`) as HTMLSelectElement).value).toBe("");

    // Enter moves to the same column in the next row.
    const owner = cell(`${third} owner`);
    owner.focus();
    fireEvent.keyDown(owner, { key: "Enter" });
    expect(document.activeElement).toBe(cell(`${ordered[3]} owner`));
  });

  it("applies a bulk owner to the selected rows", { timeout: 15000 }, async () => {
    saved.length = 0;
    const { ordered } = setup("table");
    await waitFor(() => expect(cell(`Select ${ordered[4]}`)).toBeInTheDocument());
    fireEvent.click(cell(`Select ${ordered[4]}`));
    fireEvent.click(cell(`Select ${ordered[5]}`));
    const bar = screen.getByRole("region", { name: "Bulk actions" });
    expect(bar).toHaveTextContent("2 selected");
    const ownerInput = bar.querySelector("input") as HTMLInputElement;
    fireEvent.change(ownerInput, { target: { value: "Compliance" } });
    fireEvent.click(within(bar).getAllByRole("button", { name: "Set" })[0]!);
    expect((cell(`${ordered[4]} owner`) as HTMLInputElement).value).toBe("Compliance");
    expect((cell(`${ordered[5]} owner`) as HTMLInputElement).value).toBe("Compliance");
    expect((cell(`${ordered[6]} owner`) as HTMLInputElement).value).toBe("");
    await waitFor(
      () => expect(saved.filter((r) => r.control_owner === "Compliance")).toHaveLength(2),
      { timeout: 3000 },
    );
  });

  it("guides a contributor through questions with the workbook's score meanings", async () => {
    saved.length = 0;
    const { ordered } = setup("guided");
    const region = await screen.findByRole("region", { name: "Guided questions" });
    expect(region).toHaveTextContent(ordered[2]!);
    fireEvent.click(screen.getByRole("button", { name: "Yes, it applies" }));
    fireEvent.click(
      screen.getByRole("button", { name: /3\s*Implemented \/ operating effectively/ }),
    );
    fireEvent.click(screen.getByRole("button", { name: /Save and next/ }));
    await waitFor(() => expect(region).toHaveTextContent(ordered[3]!));
    expect(saved.at(-1)).toMatchObject({ applicability: "Yes", score: 3 });
    // "No, not applicable" can be saved without a score.
    fireEvent.click(screen.getByRole("button", { name: "No, not applicable" }));
    expect(screen.queryByText("2. How well is it in place today?")).toBeNull();
    expect(screen.getByRole("button", { name: /Save and next/ })).not.toBeDisabled();
  });

  it("confirms copied answers and records a risk class for the assessment", async () => {
    saved.length = 0;
    const { ordered } = setup("table", true);
    expect(await screen.findByText(/2 answers copied from the previous/)).toBeInTheDocument();
    fireEvent.click(cell(`Confirm ${ordered[0]}`));
    await waitFor(
      () => expect(saved.at(-1)).toMatchObject({ needs_confirmation: false, score: 3 }),
      { timeout: 3000 },
    );
    const risk = cell(`${ordered[1]} risk class`) as HTMLSelectElement;
    expect(risk.options[0]!.text).toMatch(/\(default\)/);
    fireEvent.change(risk, { target: { value: "Low" } });
    await waitFor(
      () => expect(saved.at(-1)).toMatchObject({ risk_class: "Low", needs_confirmation: false }),
      { timeout: 3000 },
    );
  });

  it("explains why a draft assessment cannot be scored", async () => {
    const base = demoWorkspaceForRole("admin") as any;
    const assessment = { ...base.assessments[0], lifecycle_status: "Draft", is_demo: false };
    const data = {
      ...base,
      userId: "me",
      roles: [{ user_id: "me", role: "super_admin" }],
      assessments: [assessment],
      evaluations: [],
      evidenceRecords: [],
      registerLinks: [],
    };
    localStorage.setItem("bati-controls-layout", "guided");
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
    render(
      <QueryClientProvider client={new QueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText("Scores can't be entered yet: this assessment is Draft"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit the assessment" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Yes, it applies" })).toBeDisabled();
  });
  it("keeps the control linkage monitor collapsed so score entry stays near the top", async () => {
    setup();
    await waitFor(() =>
      expect(
        document.querySelector('details[aria-label="Control linkage monitor"]'),
      ).not.toBeNull(),
    );
    const monitor = document.querySelector(
      'details[aria-label="Control linkage monitor"]',
    ) as HTMLDetailsElement;
    expect(monitor.open).toBe(false);
    expect(monitor.querySelector("summary")?.textContent).toMatch(/click to expand/);
  });
  it("keeps a scoring bar with progress per service and moves to the next unscored control", async () => {
    const { ordered } = setup("form");
    await waitFor(() => expect(heading()).toBe(ordered[2]));
    const bar = screen.getByRole("region", { name: "Scoring progress" });
    expect(within(bar).getByText(`2/${ordered.length} controls resolved`)).toBeInTheDocument();
    fireEvent.click(within(bar).getByRole("button", { name: /Next unscored/ }));
    await waitFor(() => expect(heading()).toBe(ordered[3]));
    fireEvent.click(within(bar).getByRole("button", { name: /Next unscored/ }));
    await waitFor(() => expect(heading()).toBe(ordered[4]));
    const chips = within(bar).getAllByRole("button", { pressed: false });
    fireEvent.click(chips[0]!);
    expect(chips[0]).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(bar).getByRole("button", { name: "All" }));
    expect(within(bar).getByRole("button", { name: "All" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("moves the table to the next unscored row", { timeout: 15000 }, async () => {
    const { ordered } = setup("table");
    await waitFor(() =>
      expect(screen.getByRole("region", { name: /Control input table/i })).toBeInTheDocument(),
    );
    const scrolled: string[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this.getAttribute("data-control-id") ?? "");
    } as any;
    fireEvent.click(screen.getByRole("button", { name: /Next unscored/ }));
    await waitFor(() => expect(scrolled.length).toBe(1));
    const row = document.querySelector(`tr[data-control-id="${scrolled[0]}"]`)!;
    // The table opens on the first open control (the third), so Next moves to the fourth.
    expect(row.querySelector("th")?.textContent).toContain(ordered[3]);
    expect(document.activeElement).toBe(cell(`${ordered[3]} applicable`));
  });
});
