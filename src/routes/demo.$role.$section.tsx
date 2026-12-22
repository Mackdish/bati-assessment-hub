import { createFileRoute, redirect } from "@tanstack/react-router";

// Preserve previously shared URLs without exposing demonstration workspaces.
export const Route = createFileRoute("/demo/$role/$section")({
  beforeLoad: () => {
    throw redirect({ to: "/", statusCode: 301 });
  },
});
