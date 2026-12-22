import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/demo/$role/assessments/$id/controls")({
  beforeLoad: () => {
    throw redirect({ to: "/", statusCode: 301 });
  },
});
