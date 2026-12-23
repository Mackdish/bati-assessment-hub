import { demoOrganizations } from "@/features/bati/demo";
import { sourceMethodology, type Assessment } from "./model";
import type { WorkspaceData } from "./queries";

const timestamp = "2026-11-30T00:00:00Z";
const metadata = {
  created_at: timestamp,
  updated_at: timestamp,
  created_by: null,
  updated_by: null,
};
const assessments: Assessment[] = demoOrganizations.map((org, index) => ({
  ...metadata,
  id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
  organization_id: org.id,
  reference: `BATI-2026-00${index + 1}`,
  period: "2026",
  methodology_version_id: sourceMethodology.version.id,
  assessment_version: 1,
  reference_date: "2026-11-30",
  testing_reliability: 0.8,
  score_input_revision: 0,
  lifecycle_status: index === 3 ? "Draft" : "In Progress",
  status: index === 3 ? "Pending" : "In progress",
  paused: false,
  duplicate_authorized: false,
  duplicate_reason: "",
  priority: "Normal",
  scope: "Illustrative assessment of AI governance across all ten BATI services.",
  sector: org.sector,
  sector_original_value: null,
  start_date: "2026-11-01",
  end_date: "2026-12-31",
  due_at: null,
  progress: 0,
  ces: null,
  eas: null,
  oas: null,
  latest_score_run_id: null,
  is_demo: true,
}));

export const demoAssessmentWorkspace: WorkspaceData = {
  userId: "demo",
  organizations: demoOrganizations.map((org) => ({
    id: org.id,
    name: org.name,
    sector: org.sector,
    country: org.country,
    is_demo: true,
    self_service_creator_id: null,
    sector_original_value: null,
    created_at: timestamp,
    updated_at: timestamp,
  })),
  assessments,
  controls: sourceMethodology.controls.map((c) => ({ ...metadata, ...c })),
  services: sourceMethodology.services.map((s) => ({ ...metadata, ...s })),
  evaluations: [],
  assignments: [],
  profiles: [],
  roles: [],
  history: [],
  oasInputs: [],
  scoreRuns: [],
  evidenceRecords: [],
  incidents: [],
  remediations: [],
  aiSystems: [],
  models: [],
  registerLinks: [],
  oasSuggestions: [],
  releaseGates: [],
  releaseEvents: [],
  myOrganizations: [],
};

export function demoWorkspaceForRole(role: string): WorkspaceData {
  return role === "client"
    ? {
        ...demoAssessmentWorkspace,
        assessments: assessments.filter((a) => a.organization_id === demoOrganizations[0]?.id),
      }
    : demoAssessmentWorkspace;
}
