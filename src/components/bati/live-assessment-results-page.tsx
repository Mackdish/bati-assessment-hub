import { useSuspenseQuery } from "@tanstack/react-query";
import { NextStepBanner } from "./next-step-banner";
import { assessmentWorkspaceQuery } from "@/features/assessments/queries";
import type { DashboardRole } from "@/features/bati/model";
import { AppLayout } from "./layout";
import { AssessmentScoringPanel } from "./scoring-panel";
import { Empty } from "./primitives";
import { FormalReportsPanel } from "./formal-reports";
import { ServiceReadinessHeatmap } from "./service-heatmap";

export function LiveAssessmentResultsPage({ role, id }: { role: DashboardRole; id: string }) {
  const { data } = useSuspenseQuery(assessmentWorkspaceQuery);
  const assessment = data.assessments.find((a) => a.id === id);
  if (!assessment)
    return (
      <Empty
        title="Assessment unavailable"
        description="This assessment is unavailable to your account."
      />
    );
  const releaseGate = (data as any).releaseGates?.find(
    (item: any) => item.assessment_id === assessment.id,
  );
  return (
    <AppLayout role={role} section="assessments" demo={false}>
      <div className="page-heading">
        <div>
          <h1>{assessment.reference} · Results</h1>
          <p>
            {assessment.period} · {assessment.lifecycle_status}
          </p>
        </div>
      </div>
      <NextStepBanner data={data} assessmentId={assessment.id} role={role} hideAction="results" />
      <AssessmentScoringPanel data={data} assessment={assessment} role={role} canEdit={false} />
      <div className="mt-6">
        <ServiceReadinessHeatmap data={data} assessment={assessment as any} />
      </div>
      <div className="mt-6">
        <FormalReportsPanel
          assessmentId={assessment.id}
          organizationId={assessment.organization_id}
          completed={assessment.lifecycle_status === "Completed"}
          ready={releaseGate?.release_status === "READY"}
        />
      </div>
    </AppLayout>
  );
}
