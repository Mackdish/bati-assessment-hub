import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

const calls: { table: string; or?: string }[] = [];
const tables: Record<string, any[]> = {
  audit_logs: [
    {
      id: "1",
      created_at: "2026-12-28T10:00:00Z",
      action: "Signed in",
      category: "security",
      actor_id: "u1",
      organization_id: null,
      ip_address: "41.90.1.2",
      user_agent: "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36",
      details: {},
    },
    {
      id: "2",
      created_at: "2026-12-28T09:00:00Z",
      action: "Insert evidence records EV-001",
      category: "activity",
      actor_id: "u1",
      organization_id: "o1",
      details: {},
    },
  ],
  organization_members: [{ user_id: "u1" }, { user_id: "u2" }],
  profiles: [{ id: "u1", display_name: "Sant Czola" }],
  organizations: [{ id: "o1", name: "Cazola" }],
};

function chain(table: string) {
  const call: { table: string; or?: string } = { table };
  calls.push(call);
  const q: any = {
    select: () => q,
    order: () => q,
    limit: () => q,
    eq: () => q,
    in: () => q,
    or: (expr: string) => {
      call.or = expr;
      return q;
    },
    then: (resolve: any) => resolve({ data: tables[table] ?? [], error: null }),
  };
  return q;
}
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: (t: string) => chain(t) } }));

import { AuditLog } from "./audit-log";

function renderLog(props: Parameters<typeof AuditLog>[0]) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AuditLog {...props} />
    </QueryClientProvider>,
  );
}

describe("security and activity log", () => {
  it("shows security events with names and browser details, and switches category", async () => {
    renderLog({ scope: "platform" });
    expect(await screen.findByText("Signed in")).toBeInTheDocument();
    expect(screen.getByText("Sant Czola")).toBeInTheDocument();
    expect(screen.getByText("IP 41.90.1.2 · Chrome on Windows")).toBeInTheDocument();
    expect(screen.queryByText("Insert evidence records EV-001")).toBeNull();
    fireEvent.change(screen.getByLabelText("Log category"), { target: { value: "all" } });
    expect(screen.getByText("Insert evidence records EV-001")).toBeInTheDocument();
    expect(screen.getByText("Cazola")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search the log"), { target: { value: "41.90" } });
    expect(screen.queryByText("Insert evidence records EV-001")).toBeNull();
  });

  it("limits an organisation admin's view to the organisation and its members", async () => {
    calls.length = 0;
    renderLog({ scope: "organisation", organisationId: "o1" });
    await screen.findByText("Signed in");
    const logQuery = calls.find((c) => c.table === "audit_logs");
    expect(logQuery?.or).toBe(
      "organization_id.eq.o1,and(organization_id.is.null,actor_id.in.(u1,u2))",
    );
    expect(screen.queryByRole("columnheader", { name: "Organisation" })).toBeNull();
  });
});
