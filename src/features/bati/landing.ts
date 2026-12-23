import { dashboardForRole, type DashboardRole } from "./model";

export type Landing = { kind: "create-organisation" } | { kind: "workspace"; role: DashboardRole };

/**
 * Where a signed-in user should land. Organisation members without a platform
 * role (most institution users) belong in the client workspace; only users
 * with neither a platform role nor any organisation membership are sent to
 * create an organisation.
 */
export function landingFor(platformRoles: string[], organisationCount: number): Landing {
  if (platformRoles.length) return { kind: "workspace", role: dashboardForRole(platformRoles) };
  if (organisationCount > 0) return { kind: "workspace", role: "client" };
  return { kind: "create-organisation" };
}
