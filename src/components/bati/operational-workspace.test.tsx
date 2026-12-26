import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

// A tiny in-memory stand-in for the Supabase client, enough for the register page.
const db: Record<string, any[]> = {};
const updates: any[] = [];
const inserts: any[] = [];
function query(table: string) {
  let rows = [...(db[table] ?? [])];
  const chain: any = {
    select: () => chain,
    eq: (k: string, v: any) => {
      rows = rows.filter((r) => r[k] === v);
      return chain;
    },
    order: () => chain,
    limit: () => chain,
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
    then: (resolve: any) => resolve({ data: rows, error: null }),
    update: (patch: any) => {
      const target: any = {
        eq: (k: string, v: any) => {
          target.filters = [...(target.filters ?? []), [k, v]];
          return target;
        },
        then: (resolve: any) => {
          updates.push({ table, patch, filters: target.filters });
          const failing = table === "incidents" && patch.risk_level === "Critical";
          resolve({ error: failing ? { message: "check constraint" } : null });
        },
      };
      return target;
    },
    insert: (row: any) => {
      inserts.push({ table, row });
      db[table] = [...(db[table] ?? []), { ...row, id: `new-${inserts.length}` }];
      return Promise.resolve({ error: null });
    },
  };
  return chain;
}
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: "u1" } }, error: null }) },
    from: (t: string) => query(t),
    storage: { from: () => ({}) },
  },
}));
vi.mock("@tanstack/react-start", async (orig) => ({
  ...(await orig<any>()),
  useServerFn: () => async () => ({}),
}));
vi.mock("./formal-reports", () => ({ IssuedReportsList: () => null }));

import { OperationalWorkspace } from "./operational-workspace";

const renderSection = (section: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <OperationalWorkspace
        section={section}
        organizations={[{ id: "o1", name: "Acme" } as any]}
        role="client"
      />
    </QueryClientProvider>,
  );

describe("register lists", () => {
  beforeEach(() => {
    updates.length = 0;
    inserts.length = 0;
    db["remediation_actions"] = [
      {
        id: "r1",
        organization_id: "o1",
        reference: "REM-004",
        title: "Fix logging",
        owner: "",
        status: "Open",
        risk_level: "Low",
        due_date: null,
      },
    ];
    db["incidents"] = [
      {
        id: "i1",
        organization_id: "o1",
        reference: "INC-001",
        title: "Outage",
        owner: "",
        status: "Open",
        risk_level: "Low",
        due_date: null,
      },
    ];
  });

  it("edits status and owner in place", async () => {
    renderSection("remediation");
    const status = (await screen.findByLabelText("REM-004 status")) as HTMLSelectElement;
    expect([...status.options].map((o) => o.value)).toEqual([
      "Open",
      "In Progress",
      "Blocked",
      "Pending Validation",
      "Closed",
    ]);
    fireEvent.change(status, { target: { value: "Pending Validation" } });
    await waitFor(() =>
      expect(updates.at(-1)).toMatchObject({
        table: "remediation_actions",
        patch: { status: "Pending Validation", updated_by: "u1" },
        filters: [
          ["id", "r1"],
          ["organization_id", "o1"],
        ],
      }),
    );
    const owner = screen.getByLabelText("REM-004 owner");
    fireEvent.change(owner, { target: { value: "  Jane  " } });
    fireEvent.blur(owner);
    await waitFor(() => expect(updates.at(-1)?.patch).toMatchObject({ owner: "Jane" }));
  });

  it("quick-adds a record with the next reference", async () => {
    renderSection("remediation");
    const title = await screen.findByLabelText("New record title");
    expect(screen.getByLabelText("New record reference")).toHaveAttribute("placeholder", "REM-005");
    fireEvent.change(title, { target: { value: "Retrain model" } });
    fireEvent.keyDown(title, { key: "Enter" });
    await waitFor(() =>
      expect(inserts[0]).toMatchObject({
        table: "remediation_actions",
        row: {
          reference: "REM-005",
          title: "Retrain model",
          organization_id: "o1",
          status: "Open",
          risk_level: "Low",
        },
      }),
    );
    expect(await screen.findByText(/REM-005 added/)).toBeInTheDocument();
  });

  it("explains why a critical incident needs a containment deadline", async () => {
    renderSection("incidents");
    const risk = (await screen.findByLabelText("INC-001 risk")) as HTMLSelectElement;
    expect([...risk.options].map((o) => o.text)).toContain("P1 Critical");
    fireEvent.change(risk, { target: { value: "Critical" } });
    expect(await screen.findByText(/needs a containment deadline/)).toBeInTheDocument();
  });
});
