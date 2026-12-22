import { queryOptions } from "@tanstack/react-query";
import { getAssessmentWorkspace, getPhase5Workspace } from "./data.functions";
export const assessmentWorkspaceQuery = queryOptions({
  queryKey: ["bati", "assessments"],
  queryFn: () => getAssessmentWorkspace(),
  staleTime: 15000,
});
export type WorkspaceData = Awaited<ReturnType<typeof getAssessmentWorkspace>>;

export const phase5WorkspaceQuery = queryOptions({
  queryKey: ["bati", "phase5"],
  queryFn: () => getPhase5Workspace(),
  staleTime: 15000,
});
export type Phase5WorkspaceData = Awaited<ReturnType<typeof getPhase5Workspace>>;
