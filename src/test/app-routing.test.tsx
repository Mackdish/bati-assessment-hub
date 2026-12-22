import { QueryClient } from "@tanstack/react-query";
import { createRouter, createMemoryHistory, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it.each([
    "/demo/admin/dashboard",
    "/demo/client/dashboard",
    "/demo/assessor/dashboard",
    "/demo/admin/assessments/example/controls",
  ])("retires demo destination %s to the landing page", async (path) => {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: [path] }),
      context: { queryClient: new QueryClient() },
    });
    await router.load();
    expect(router.state.location.pathname).toBe("/");
    expect(router.state.matches.at(-1)?.routeId).toBe("/");
  });
  it.each([
    ["/auth", "/auth"],
    ["/signup", "/signup"],
    ["/create-organisation", "/_authenticated/create-organisation"],
    ["/admin/dashboard", "/_authenticated/$role/$section"],
    ["/client/dashboard", "/_authenticated/$role/$section"],
    ["/assessor/dashboard", "/_authenticated/$role/$section"],
    ["/demo/admin/organizations", "/demo/$role/$section"],
    ["/demo/client/dashboard", "/demo/$role/$section"],
    ["/demo/assessor/assessments", "/demo/$role/$section"],
    [
      "/admin/assessments/20000000-0000-4000-8000-000000000001/controls",
      "/_authenticated/$role/assessments/$id/controls",
    ],
    [
      "/client/assessments/20000000-0000-4000-8000-000000000001/controls",
      "/_authenticated/$role/assessments/$id/controls",
    ],
    [
      "/assessor/assessments/20000000-0000-4000-8000-000000000001/controls",
      "/_authenticated/$role/assessments/$id/controls",
    ],
    [
      "/demo/admin/assessments/20000000-0000-4000-8000-000000000001/controls",
      "/demo/$role/assessments/$id/controls",
    ],
  ])("resolves linked destination %s", (path, routeId) => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });
    expect(router.matchRoutes(path).at(-1)?.routeId).toBe(routeId);
  });
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });
});
