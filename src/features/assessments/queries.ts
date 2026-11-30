import {queryOptions} from '@tanstack/react-query';
import {getAssessmentWorkspace} from './data.functions';
export const assessmentWorkspaceQuery=queryOptions({queryKey:['bati','assessments'],queryFn:()=>getAssessmentWorkspace(),staleTime:15000});
export type WorkspaceData=Awaited<ReturnType<typeof getAssessmentWorkspace>>;
