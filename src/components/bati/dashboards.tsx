import type { ReactNode } from "react";
import { Building2, ClipboardCheck, CircleCheck, Clock3, FileCheck2 } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import type { OrganizationRow } from "@/features/bati/demo";
import type { DashboardRole } from "@/features/bati/model";
import { Panel, Kpi, Status, ViewLink, Empty } from "./primitives";
export function OrganizationTable({
  rows,
  onView,
}: {
  rows: OrganizationRow[];
  onView?: () => void;
}) {
  return (
    <>
      <div className="table-scroll mt-5">
        <table className="data-table">
          <thead>
            <tr>
              <th>Organisation</th>
              <th>Country</th>
              <th>Assessment status</th>
              <th>Assessor</th>
              <th>Last activity</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>
                  <div className="org-cell">
                    <div className="org-icon">{row.initials}</div>
                    <div>
                      <strong>{row.name}</strong>
                      <small>{row.sector}</small>
                    </div>
                  </div>
                </td>
                <td>{row.country}</td>
                <td>
                  <Status status={row.status} />
                </td>
                <td>{row.assessor}</td>
                <td className="text-muted-foreground">{row.activity}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="table-footer">
        <span>Showing {rows.length} organisations</span>
        {onView && <ViewLink onClick={onView}>Manage organisations</ViewLink>}
      </div>
    </>
  );
}
export function Dashboard({
  role,
  rows = [],
  children,
}: {
  role: DashboardRole;
  rows?: OrganizationRow[];
  /** The role's own summary, shown first. */
  children?: ReactNode;
}) {
  const navigate = useNavigate();
  const go = (section: string) => navigate({ to: "/$role/$section", params: { role, section } });
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>
            {role === "admin"
              ? "Platform overview"
              : role === "assessor"
                ? "My assessment workspace"
                : "Organisation overview"}
          </h1>
          <p>Your live BATI governance workspace.</p>
        </div>
        <Button variant="outline" onClick={() => go("organizations")}>
          <Building2 />
          Organisations
        </Button>
      </div>
      {children}
      {/* With a role summary present, the platform counts are only useful to administrators. */}
      {(!children || role === "admin") && (
        <div className="kpi-grid">
          <Kpi
            label="Organisations"
            value={rows.length}
            icon={Building2}
            foot="Visible to your account"
          />
          <Kpi
            label="Active assessments"
            value={rows.filter((r) => r.status === "In progress").length}
            icon={ClipboardCheck}
            foot="Currently in progress"
          />
          <Kpi
            label="Completed"
            value={rows.filter((r) => r.status === "Completed").length}
            icon={CircleCheck}
            foot="Assessment records"
          />
          <Kpi
            label="Pending"
            value={rows.filter((r) => r.status === "Pending").length}
            icon={Clock3}
            foot="Not yet started"
          />
          <Kpi
            label="Awaiting review"
            value={rows.filter((r) => r.status === "Awaiting review").length}
            icon={FileCheck2}
            foot="Pending sign-off"
          />
        </div>
      )}
      {rows.length ? (
        <Panel title="Organisation assessments">
          <OrganizationTable rows={rows} onView={() => go("organizations")} />
        </Panel>
      ) : (
        <Empty
          title="Your workspace is ready"
          description="Your administrator can add an organisation and assign assessment access. No assessment records are available yet."
        />
      )}
    </>
  );
}
