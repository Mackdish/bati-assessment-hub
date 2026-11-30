import {createFileRoute,notFound} from '@tanstack/react-router';
import {AssessmentControls} from '@/components/bati/assessment-controls';
import {demoWorkspaceForRole} from '@/features/assessments/demo';
import {batiHead,workspaceParams} from '@/features/bati/routing';

export const Route=createFileRoute('/demo/$role/assessments/$id/controls')({
  beforeLoad:({params})=>workspaceParams(params.role,'assessments'),
  loader:({params})=>{
    const data=demoWorkspaceForRole(params.role),assessment=data.assessments.find(a=>a.id===params.id);
    if(!assessment)throw notFound();return {data,assessment};
  },
  head:({loaderData,params})=>batiHead(`${loaderData?.assessment.reference??'Assessment'} · ${params.role} controls demo`,'Read-only BATI assessment demonstration using original workbook controls; no certified results.'),
  component:Page,
});
function Page(){const {role}=Route.useRouteContext();const {data,assessment}=Route.useLoaderData();return <AssessmentControls data={data} assessment={assessment} role={role} demo/>;}