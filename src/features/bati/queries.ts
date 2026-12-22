import { queryOptions } from "@tanstack/react-query";
import { getWorkspace } from "./data.functions";
export const workspaceQuery = queryOptions({
  queryKey: ["bati", "workspace"],
  queryFn: () => getWorkspace(),
  staleTime: 30_000,
});
