import { useSuspenseQuery } from "@tanstack/react-query";
import { assessmentWorkspaceQuery } from "@/features/assessments/queries";
import type { DashboardRole } from "@/features/bati/model";
import { AssessmentControls } from "./assessment-controls";
import { Empty } from "./primitives";

export function LiveAssessmentPage({ role, id }: { role: DashboardRole; id: string }) {
  const { data } = useSuspenseQuery(assessmentWorkspaceQuery);
  const assessment = data.assessments.find((a) => a.id === id);
  return assessment ? (
    <AssessmentControls data={data} assessment={assessment} role={role} demo={false} />
  ) : (
    <Empty
      title="Assessment unavailable"
      description="This assessment is unavailable to your account."
    />
  );
}
