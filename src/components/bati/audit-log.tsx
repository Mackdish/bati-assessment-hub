import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Search, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  auditCsv,
  describeDetails,
  matchesAuditFilter,
  type AuditCategory,
  type AuditRow,
} from "@/features/governance/audit";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Empty, Panel } from "./primitives";

function Table({ headers, children }: { headers: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left">
            {headers.map((h) => (
              <th key={h} className="p-3 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const LIMIT = 1000;

/**
 * Security and activity log. Row-level security decides what each reader sees: super
 * administrators everything; organisation administrators their organisation's entries and
 * their members' sign-ins and account changes.
 */
export function AuditLog({
  scope,
  organisationId,
}: {
  scope: "platform" | "organisation";
  /** Organisation administrators: only this organisation's entries and its members' events. */
  organisationId?: string;
}) {
  const [category, setCategory] = useState<"all" | AuditCategory>("security");
  const [search, setSearch] = useState("");
  const { data, isLoading, error } = useQuery({
    queryKey: ["audit-log", scope, organisationId ?? null],
    queryFn: async () => {
      let query = (supabase as any)
        .from("audit_logs")
        .select(
          "id,created_at,action,category,actor_id,organization_id,ip_address,user_agent,details",
        )
        .order("created_at", { ascending: false })
        .limit(LIMIT);
      if (organisationId) {
        const members = await supabase
          .from("organization_members")
          .select("user_id")
          .eq("organization_id", organisationId);
        if (members.error) throw members.error;
        const ids = (members.data ?? []).map((m) => m.user_id);
        query = query.or(
          [
            `organization_id.eq.${organisationId}`,
            ids.length ? `and(organization_id.is.null,actor_id.in.(${ids.join(",")}))` : null,
          ]
            .filter(Boolean)
            .join(","),
        );
      }
      const logs = await query;
      if (logs.error) throw logs.error;
      const rows = (logs.data ?? []) as AuditRow[];
      const actorIds = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))] as string[];
      const orgIds = [...new Set(rows.map((r) => r.organization_id).filter(Boolean))] as string[];
      const [profiles, orgs] = await Promise.all([
        actorIds.length
          ? supabase.from("profiles").select("id,display_name").in("id", actorIds)
          : Promise.resolve({ data: [], error: null }),
        orgIds.length
          ? supabase.from("organizations").select("id,name").in("id", orgIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
      return {
        rows,
        people: new Map((profiles.data ?? []).map((p: any) => [p.id, p.display_name as string])),
        orgs: new Map((orgs.data ?? []).map((o: any) => [o.id, o.name as string])),
      };
    },
    staleTime: 15000,
  });
  const nameOf = useMemo(
    () => (row: AuditRow) => ({
      actor: row.actor_id
        ? (data?.people.get(row.actor_id) ?? `User ${row.actor_id.slice(0, 8)}`)
        : "System",
      organisation: row.organization_id
        ? (data?.orgs.get(row.organization_id) ?? row.organization_id.slice(0, 8))
        : "",
    }),
    [data],
  );
  const shown = useMemo(
    () =>
      (data?.rows ?? []).filter((row) =>
        matchesAuditFilter(row, { category, search }, nameOf(row)),
      ),
    [data, category, search, nameOf],
  );
  function download() {
    const blob = new Blob([auditCsv(shown, nameOf)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bati-${category === "all" ? "audit" : category}-log-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <Panel
      title="Security and activity log"
      subtitle={
        scope === "platform"
          ? `Sign-ins, account and role changes, invitations, deletions, reports and settings. Latest ${LIMIT} entries; entries cannot be edited or deleted.`
          : `Your organisation's changes and your members' sign-ins and account changes. Latest ${LIMIT} entries; entries cannot be edited or deleted.`
      }
    >
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className="field">
          Show
          <select
            aria-label="Log category"
            value={category}
            onChange={(e) => setCategory(e.target.value as "all" | AuditCategory)}
          >
            <option value="security">Security events</option>
            <option value="activity">Other activity</option>
            <option value="all">Everything</option>
          </select>
        </label>
        <div className="relative min-w-64 flex-1 max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            aria-label="Search the log"
            placeholder="Search action, person, organisation or IP"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Button type="button" variant="outline" onClick={download} disabled={!shown.length}>
          <Download className="h-4 w-4" aria-hidden /> Download CSV
        </Button>
      </div>
      {error ? (
        <p className="text-sm text-destructive">
          Could not load the log: {(error as Error).message}
        </p>
      ) : isLoading ? (
        <p className="text-sm text-muted-foreground">Loading the log…</p>
      ) : shown.length ? (
        <Table
          headers={[
            "Time",
            "Event",
            "Who",
            ...(scope === "platform" ? ["Organisation"] : []),
            "Details",
          ]}
        >
          {shown.map((row) => {
            const names = nameOf(row);
            return (
              <tr key={row.id} className="border-b last:border-0">
                <td className="whitespace-nowrap p-3">
                  {new Date(row.created_at).toLocaleString()}
                </td>
                <td className="p-3">
                  {row.category === "security" && (
                    <ShieldCheck
                      className="mr-1 inline h-3.5 w-3.5 text-primary"
                      aria-label="Security event"
                    />
                  )}
                  {row.action}
                </td>
                <td className="p-3">{names.actor}</td>
                {scope === "platform" && (
                  <td className="p-3">{names.organisation || "Platform"}</td>
                )}
                <td className="p-3 text-xs text-muted-foreground">{describeDetails(row)}</td>
              </tr>
            );
          })}
        </Table>
      ) : (
        <Empty
          title="Nothing to show"
          description={
            search || category !== "all"
              ? "No entries match. Try Everything or another search."
              : "Entries appear here as people sign in and work in BATI."
          }
        />
      )}
    </Panel>
  );
}
