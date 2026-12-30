import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";

const ORG = "11111111-1111-4111-8111-111111111111";
const ME = "22222222-2222-4222-8222-222222222222";
const ROLE_ADMIN = "33333333-3333-4333-8333-333333333333";
const saved: any[] = [];

vi.mock("@tanstack/react-start", async (orig) => ({
  ...(await orig<any>()),
  useServerFn: () => async (input: any) => {
    const d = input?.data ?? {};
    // The team of the organisation (getOrganisationAdminData).
    if ("organizationId" in d)
      return {
        roles: [
          {
            id: ROLE_ADMIN,
            slug: "organisation_admin",
            name: "Organisation admin",
            is_active: true,
            is_system: true,
            permissions: ["manage_all"],
          },
        ],
        members: [
          {
            user_id: ME,
            role_id: ROLE_ADMIN,
            display_name: "Sant Czola",
            role_name: "Organisation admin",
          },
        ],
        invitations: [],
      };
    // Saving the assessment (manageAssessment).
    saved.push(d);
    return { id: "44444444-4444-4444-8444-444444444444" };
  },
}));
vi.mock("./prior-results", () => ({ usePriorResults: () => ({ rows: [] }) }));

import { AssessmentManagement } from "./assessment-management";

function setup() {
  saved.length = 0;
  const data: any = {
    userId: ME,
    roles: [],
    profiles: [{ id: ME, display_name: "Sant Czola" }],
    myOrganizations: [{ id: ORG, isAdmin: true, canUpdate: true }],
    organizations: [{ id: ORG, name: "Cazola", sector: "Banking" }],
    assessments: [
      {
        id: "55555555-5555-4555-8555-555555555555",
        organization_id: ORG,
        reference: "BATI-2025-CAZOLA",
        lifecycle_status: "Completed",
        scope: "Digital lending",
        created_at: "2025-06-01",
        reference_date: "2025-06-01",
        assessment_team: { assessment_lead: "Sant Czola", ciso: "J. Doe" },
        scope_checklist: [],
        assurance_type: "self",
      },
    ],
    assignments: [],
    evaluations: [],
    controls: [],
    services: [],
    scoreRuns: [],
    history: [],
    evidenceRecords: [],
  };
  const root = createRootRoute();
  const list = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => <AssessmentManagement data={data} role="client" demo={false} />,
  });
  const controls = createRoute({
    getParentRoute: () => root,
    path: "/$role/assessments/$id/controls",
    component: () => <p>Controls page</p>,
  });
  const router = createRouter({
    routeTree: root.addChildren([list, controls]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

describe("creating an assessment", () => {
  it("fills in what is known and starts scoring in one step", { timeout: 15000 }, async () => {
    const router = setup();
    fireEvent.click(await screen.findByRole("button", { name: /New assessment/ }));
    const note = await screen.findByText(/Filled in from the organisation and BATI-2025-CAZOLA/);
    expect(note.textContent).toMatch(/sector, assessment team names, scope, assessment type/);
    expect(screen.getByDisplayValue("Digital lending")).toBeInTheDocument();
    expect(screen.getByDisplayValue("J. Doe")).toBeInTheDocument();
    // The team list must have loaded before the creator can be made the lead.
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /Sant Czola/ })).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: /Create and start scoring/ }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/\/controls$/));
    expect(router.state.location.pathname).toBe(
      "/client/assessments/44444444-4444-4444-8444-444444444444/controls",
    );
    expect(saved[0]).toMatchObject({
      organization_id: ORG,
      lifecycle_status: "In Progress",
      lead_id: ME,
      sector: "Banking",
      assessment_type: "Periodic",
      scope: "Digital lending",
    });
  });

  it("saves a draft without starting", { timeout: 15000 }, async () => {
    const router = setup();
    fireEvent.click(await screen.findByRole("button", { name: /New assessment/ }));
    fireEvent.click(await screen.findByRole("button", { name: /Save as draft/ }));
    await waitFor(() => expect(saved.length).toBe(1));
    expect(saved[0]).toMatchObject({ lifecycle_status: "Draft", lead_id: "" });
    expect(router.state.location.pathname).toBe("/");
  });
});
