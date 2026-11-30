import { createFileRoute } from "@tanstack/react-router";
import { WorkspacePage } from '@/components/bati/workspace-page';
import { batiHead } from '@/features/bati/routing';

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  head: () => batiHead('Platform overview demo', 'Backspace AI Trust™ assessment platform demonstration. Sample scores are not certified assessment results.'),
  component: Index,
});

// IMPORTANT: Replace this placeholder. See ./README.md for routing conventions.
function Index() {
  return <WorkspacePage role="admin" section="dashboard" demo/>;
}
