import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Search, RefreshCw, Users, ClipboardList, ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { assessmentWorkspaceQuery } from "@/features/assessments/queries";
import { completion } from "@/features/assessments/model";
import { Panel, Empty } from "./primitives";

type Row = any;

export function AssessorManagement() {
  const [search, setSearch] = useState("");
  const { data, isLoading, error, refetch } = useQuery(assessmentWorkspaceQuery);
  const assessors = useMemo(() => {
    if (!data) return [];
    return data.profiles
      .filter((profile) =>
        data.roles.some((role) => role.user_id === profile.id && role.role === "assessor"),
      )
      .map((profile) => {
        const assignments = data.assignments.filter((item) => item.assessor_id === profile.id);
        const active = assignments.filter((item) => {
          const assessment = data.assessments.find((row) => row.id === item.assessment_id);
          return assessment && !["Completed", "Closed"].includes(assessment.lifecycle_status);
        });
        return { ...profile, assignments, active };
      })
      .filter((profile) =>
        [profile.display_name, profile.id].join(" ").toLowerCase().includes(search.toLowerCase()),
      );
  }, [data, search]);

  const assignmentRows = useMemo(() => {
    if (!data) return [];
    return data.assignments
      .filter((assignment) => assessors.some((assessor) => assessor.id === assignment.assessor_id))
      .map((assignment) => ({
        ...assignment,
        assessor: data.profiles.find((profile) => profile.id === assignment.assessor_id),
        assessment: data.assessments.find((item) => item.id === assignment.assessment_id)!,
      }))
      .filter((row) => row.assessment)
      .sort((a, b) =>
        (b.assessment?.created_at ?? "").localeCompare(a.assessment?.created_at ?? ""),
      );
  }, [data, assessors]);

  return (
    <div className="space-y-6">
      <div className="page-heading">
        <div>
          <h1>Assessor management</h1>
          <p>Monitor assessor accounts, workloads and assessment assignments across BATI.</p>
        </div>
        <Button variant="outline" onClick={() => void refetch()} disabled={isLoading}>
          <RefreshCw className="mr-2 h-4 w-4" />
          Refresh
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <article className="kpi">
          <div className="kpi-top">Registered assessors</div>
          <div className="kpi-value">{data ? assessors.length : "—"}</div>
          <div className="kpi-foot">Users with the assessor platform role</div>
        </article>
        <article className="kpi">
          <div className="kpi-top">Active assignments</div>
          <div className="kpi-value">
            {data ? assessors.reduce((n, item) => n + item.active.length, 0) : "—"}
          </div>
          <div className="kpi-foot">Assignments on open assessments</div>
        </article>
        <article className="kpi">
          <div className="kpi-top">Unassigned assessments</div>
          <div className="kpi-value">
            {data
              ? data.assessments.filter(
                  (item) => !data.assignments.some((a) => a.assessment_id === item.id),
                ).length
              : "—"}
          </div>
          <div className="kpi-foot">Assessments without an assigned assessor</div>
        </article>
      </div>
      <Panel
        title={`Assessor directory (${assessors.length})`}
        subtitle="Assessor accounts are provisioned through platform user invitations."
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search assessor name or ID"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <Button asChild variant="outline">
            <Link to="/$role/$section" params={{ role: "admin", section: "users" }}>
              Manage user invitations <ArrowUpRight className="ml-2 h-4 w-4" />
            </Link>
          </Button>
        </div>
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading assessor records…</p>
        ) : error ? (
          <p role="alert" className="form-error">
            {error.message}
          </p>
        ) : assessors.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Assessor</th>
                  <th>Assignments</th>
                  <th>Active workload</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {assessors.map((assessor) => (
                  <tr key={assessor.id}>
                    <td>
                      <strong>{assessor.display_name || "BATI assessor"}</strong>
                      <small className="block text-muted-foreground mt-1">{assessor.id}</small>
                    </td>
                    <td>{assessor.assignments.length}</td>
                    <td>{assessor.active.length}</td>
                    <td>
                      {assessor.created_at
                        ? new Date(assessor.created_at).toLocaleDateString()
                        : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="No assessors registered"
            description="Invite a user with the Assessor platform role from User Management. They will appear here after their account is created."
          />
        )}
      </Panel>
      <Panel
        title={`Assessment assignments (${assignmentRows.length})`}
        subtitle="Assignments are managed from the assessment record so the lead assessor and supporting assessors stay in sync."
      >
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Loading assignments…</p>
        ) : assignmentRows.length ? (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Assessment</th>
                  <th>Organisation</th>
                  <th>Assessor</th>
                  <th>Assignment</th>
                  <th>Status</th>
                  <th>Progress</th>
                </tr>
              </thead>
              <tbody>
                {assignmentRows.map((row: Row) => {
                  const controls = data!.controls.filter(
                    (control) =>
                      control.methodology_version_id === row.assessment.methodology_version_id,
                  );
                  const progress = completion(
                    controls,
                    data!.evaluations.filter(
                      (evaluation) => evaluation.assessment_id === row.assessment.id,
                    ),
                  );
                  return (
                    <tr key={row.id}>
                      <td>
                        <strong>{row.assessment.reference}</strong>
                        <small className="block text-muted-foreground">
                          {row.assessment.period}
                        </small>
                      </td>
                      <td>
                        {data!.organizations.find(
                          (org) => org.id === row.assessment.organization_id,
                        )?.name ?? "—"}
                      </td>
                      <td>{row.assessor?.display_name ?? "BATI assessor"}</td>
                      <td>{row.is_lead ? "Lead assessor" : "Supporting assessor"}</td>
                      <td>
                        <span className="badge">{row.assessment.lifecycle_status}</span>
                      </td>
                      <td>
                        {progress.percent}% ({progress.assessed}/{progress.total})
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="No assessment assignments"
            description="Create an assessment and assign a lead assessor or supporting assessors to populate this register."
          />
        )}
      </Panel>
      <div className="flex justify-end">
        <Button asChild>
          <Link to="/$role/$section" params={{ role: "admin", section: "assessments" }}>
            <ClipboardList className="mr-2 h-4 w-4" />
            Manage assessments and assignments
          </Link>
        </Button>
      </div>
    </div>
  );
}
