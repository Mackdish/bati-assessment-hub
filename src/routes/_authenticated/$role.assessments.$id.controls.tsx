import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { LiveAssessmentPage } from "@/components/bati/live-assessment-page";
import { assessmentWorkspaceQuery } from "@/features/assessments/queries";
import { batiHead, workspaceParams } from "@/features/bati/routing";
import { dashboardForRole, roleCanAccess } from "@/features/bati/model";

export const Route = createFileRoute("/_authenticated/$role/assessments/$id/controls")({
  beforeLoad: ({ params }) => workspaceParams(params.role, "assessments"),
  loader: async ({ params, context }) => {
    const data = await context.queryClient.ensureQueryData(assessmentWorkspaceQuery);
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
    return { reference: assessment.reference };
  },
  head: ({ loaderData, params }) =>
    batiHead(
      `${loaderData?.reference ?? "Assessment"} · ${params.role} controls`,
      "BATI assessment control input and service completion, limited to your authorised workspace.",
    ),
  component: Page,
});
function Page() {
  const { role } = Route.useRouteContext();
  const { id } = Route.useParams();
  return <LiveAssessmentPage role={role} id={id} />;
}
