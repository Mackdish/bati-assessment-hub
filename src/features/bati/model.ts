export type Role = "super_admin" | "assessor" | "client" | "org_admin";
export type DashboardRole = "admin" | "assessor" | "client";
export function trustLevel(score: number) {
  if (!Number.isFinite(score) || score < 0 || score > 100)
    throw new Error("Score must be between 0 and 100");
  if (score < 40) return "Nascent";
  if (score < 60) return "Developing";
  if (score < 75) return "Controlled";
  if (score < 90) return "Managed";
  return "Advanced";
}
export function batiScore(ces: number, eas: number, oas: number) {
  for (const score of [ces, eas, oas]) trustLevel(score);
  return Math.round((ces * 0.7 + eas * 0.2 + oas * 0.1) * 10) / 10;
}
// Organisation members can hold any organisation role (viewer, independent reviewer,
// management attestor, board/committee or a custom role). All of them use the client
// workspace; only the platform roles super_admin and assessor have dedicated dashboards.
const PLATFORM_ONLY_ROLES = new Set(["super_admin", "assessor"]);
export function roleCanAccess(roles: string[], dashboard: string) {
  return (
    roles.includes("super_admin") ||
    (dashboard === "assessor" && roles.includes("assessor")) ||
    (dashboard === "client" && roles.some((role) => !PLATFORM_ONLY_ROLES.has(role)))
  );
}
export const dashboardForRole = (roles: string[]): DashboardRole =>
  roles.includes("super_admin")
    ? "admin"
    : roles.includes("assessor") && !roles.includes("org_admin") && !roles.includes("client")
      ? "assessor"
      : "client";
export const services = [
  "AI Regulatory Readiness Assessment",
  "AI Governance Framework",
  "AI & Model Risk Management",
  "Responsible AI & Consumer Protection",
  "AI Cybersecurity",
  "GenAI Governance",
  "Agentic AI Control Framework",
  "AI Vendor & Third-Party Assurance",
  "AI Incident Response",
  "AI Compliance Command Centre",
];
export const pageNames: Record<string, string> = {
  dashboard: "Dashboard",
  organizations: "Organisations",
  assessments: "Assessments",
  history: "History & Simulator",
  simulator: "History & Simulator",
  assessors: "Assessors",
  "control-library": "Control Library",
  evidence: "Evidence Management",
  "ai-inventory": "AI Inventory",
  "model-register": "Model Register",
  vendors: "Vendor Management",
  incidents: "Incident Management",
  remediation: "Remediation",
  regulations: "Regulatory Mapping",
  reports: "Reports & Certification",
  configuration: "BATI Configuration",
  users: "User Management",
  "audit-logs": "Audit Logs",
  settings: "Settings",
  profile: "Organisation Profile",
};
