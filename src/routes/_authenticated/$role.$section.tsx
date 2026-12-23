import { createFileRoute, redirect } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { WorkspacePage } from "@/components/bati/workspace-page";
import { workspaceQuery } from "@/features/bati/queries";
import { batiScore, dashboardForRole, pageNames, roleCanAccess } from "@/features/bati/model";
import { batiHead, workspaceParams } from "@/features/bati/routing";
import { assessmentWorkspaceQuery, phase5WorkspaceQuery } from "@/features/assessments/queries";
import type { DashboardRole } from "@/features/bati/model";
import type { OrganizationRow } from "@/features/bati/demo";

export const Route = createFileRoute("/_authenticated/$role/$section")({
  beforeLoad: ({ params }) => workspaceParams(params.role, params.section),
  loader: async ({ context }) => {
    const workspace = await context.queryClient.ensureQueryData(workspaceQuery);
    const roles = workspace.roles
      .filter((row) => row.user_id === workspace.userId)
      .map((row) => row.role);
    if (!roles.length) throw redirect({ to: "/create-organisation" });
    if (
      context.section === "users" &&
      !roles.includes("org_admin") &&
      !roles.includes("super_admin")
    )
      throw redirect({
        to: "/$role/$section",
        params: { role: dashboardForRole(roles), section: "dashboard" },
      });
    if (!roleCanAccess(roles, context.role))
      throw redirect({
        to: "/$role/$section",
        params: { role: dashboardForRole(roles), section: "dashboard" },
      });
    if (
      context.section === "assessments" ||
      (context.section === "dashboard" && context.role === "client")
    )
      await context.queryClient.ensureQueryData(assessmentWorkspaceQuery);
    if (["history", "simulator"].includes(context.section))
      await context.queryClient.ensureQueryData(phase5WorkspaceQuery);
  },
  head: ({ params }) =>
    batiHead(
      `${params.role} ${pageNames[params.section] ?? "Workspace"}`,
      "Your secure BATI organisation and assessment workspace.",
    ),
  pendingComponent: () => <div className="loading-state">Loading your workspace…</div>,
  component: LiveWorkspace,
});

function LiveWorkspace() {
  const { role, section } = Route.useRouteContext();
  const { data } = useSuspenseQuery(workspaceQuery);
  const rows = data.organizations.map((organization) => {
    const assessment = data.assessments.find((row) => row.organization_id === organization.id);
    const score =
      assessment?.ces != null && assessment.eas != null && assessment.oas != null
        ? batiScore(assessment.ces, assessment.eas, assessment.oas)
        : null;
    return {
      id: organization.id,
      name: organization.name,
      sector: organization.sector,
      country: organization.country,
      status: assessment?.status ?? "Pending",
      progress: assessment?.progress ?? 0,
      assessor: "Not displayed",
      initials: organization.name.slice(0, 2).toUpperCase(),
      score,
      activity: new Date(organization.updated_at).toLocaleDateString(),
      is_demo: organization.is_demo,
    };
  });
  const name = data.profile?.display_name || "My account";
  if (section === "history" || section === "simulator")
    return <LivePhase5 role={role} rows={rows} name={name} section={section} />;
  if (section === "assessments" || (section === "dashboard" && role === "client"))
    return <LiveAssessments role={role} rows={rows} name={name} section={section} />;
  return <WorkspacePage role={role} section={section} demo={false} rows={rows} name={name} />;
}

function LiveAssessments({
  role,
  rows,
  name,
  section,
}: {
  role: DashboardRole;
  rows: OrganizationRow[];
  name: string;
  section: string;
}) {
  const { data } = useSuspenseQuery(assessmentWorkspaceQuery);
  return (
    <WorkspacePage
      role={role}
      section={section}
      demo={false}
      rows={rows}
      name={name}
      assessmentData={data}
    />
  );
}
function LivePhase5({
  role,
  rows,
  name,
  section,
}: {
  role: DashboardRole;
  rows: OrganizationRow[];
  name: string;
  section: string;
}) {
  const { data } = useSuspenseQuery(phase5WorkspaceQuery);
  return (
    <WorkspacePage
      role={role}
      section={section}
      demo={false}
      rows={rows}
      name={name}
      phase5Data={data}
    />
  );
}
