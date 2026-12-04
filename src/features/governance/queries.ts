import { queryOptions } from '@tanstack/react-query';
import { getOperationsWorkspace } from './data.functions';

export const operationsWorkspaceQuery = queryOptions({
  queryKey: ['bati', 'operations'],
  queryFn: () => getOperationsWorkspace(),
  staleTime: 15_000,
});
export type OperationsData = Awaited<ReturnType<typeof getOperationsWorkspace>>;
