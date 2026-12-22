import { useSuspenseQuery } from "@tanstack/react-query";
import { assessmentWorkspaceQuery } from "@/features/assessments/queries";
import type { DashboardRole } from "@/features/bati/model";
import { AppLayout } from "./layout";
import { AssessmentScoringPanel } from "./scoring-panel";
import { Empty } from "./primitives";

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
      <AssessmentScoringPanel data={data} assessment={assessment} role={role} canEdit={false} />
    </AppLayout>
  );
}
