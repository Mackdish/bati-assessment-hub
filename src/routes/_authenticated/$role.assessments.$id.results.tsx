import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { LiveAssessmentResultsPage } from "@/components/bati/live-assessment-results-page";
import { assessmentWorkspaceQuery, type WorkspaceData } from "@/features/assessments/queries";
import { batiHead, workspaceParams } from "@/features/bati/routing";
import { dashboardForRole, roleCanAccess } from "@/features/bati/model";

export const Route = createFileRoute("/_authenticated/$role/assessments/$id/results")({
  beforeLoad: ({ params }) => workspaceParams(params.role, "assessments"),
  loader: async ({ params, context }) => {
    const data: WorkspaceData = await context.queryClient.ensureQueryData(assessmentWorkspaceQuery);
    // Platform roles plus organisation membership: institution users usually have only the latter.
    const roles = [
      ...data.roles.filter((r) => r.user_id === data.userId).map((r) => r.role),
      ...((data as any).myOrganizations?.length ? ["org_member"] : []),
    ];
    if (!roleCanAccess(roles, context.role))
      throw redirect({
        to: "/$role/$section",
        params: { role: dashboardForRole(roles), section: "assessments" },
      });
    const assessment = data.assessments.find((a) => a.id === params.id);
    if (!assessment) throw notFound();
    const canUpdate = ((data as any).myOrganizations ?? []).some(
      (o: { id: string; canUpdate: boolean }) => o.id === assessment.organization_id && o.canUpdate,
    );
    if (context.role === "client" && assessment.lifecycle_status !== "Completed" && !canUpdate)
      throw notFound();
    return { reference: assessment.reference };
  },
  head: ({ loaderData, params }) =>
    batiHead(
      `${loaderData?.reference ?? "Assessment"} · ${params.role} results`,
      "BATI assessment score, trust confidence and service-level results.",
    ),
  component: Page,
});
function Page() {
  const { role } = Route.useRouteContext();
  const { id } = Route.useParams();
  return <LiveAssessmentResultsPage role={role} id={id} />;
}
