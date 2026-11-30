import { createFileRoute } from '@tanstack/react-router';
import { WorkspacePage } from '@/components/bati/workspace-page';
import { batiHead, workspaceParams } from '@/features/bati/routing';
import { pageNames } from '@/features/bati/model';

export const Route = createFileRoute('/demo/$role/$section')({
  beforeLoad: ({params}) => workspaceParams(params.role, params.section),
  head: ({params}) => batiHead(`${params.role} ${pageNames[params.section] ?? 'Workspace'} demo`, 'Explore clearly labelled BATI demonstration data. Scores are illustrative, not certified results.'),
  component: DemoWorkspace,
});

function DemoWorkspace() {
  const {role, section} = Route.useRouteContext();
  return <WorkspacePage role={role} section={section} demo/>;
}