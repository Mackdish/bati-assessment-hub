import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { pageNames, type DashboardRole } from "@/features/bati/model";
import { demoOrganizations, type OrganizationRow } from "@/features/bati/demo";
import { AppLayout } from "./layout";
import { Dashboard, OrganizationTable } from "./dashboards";
import { RoleFocus } from "./role-focus";
import { DemoBanner, Empty, Panel } from "./primitives";
import { AssessmentManagement } from "./assessment-management";
import { ControlLibrary } from "./control-library";
import { demoWorkspaceForRole } from "@/features/assessments/demo";
import { sourceMethodology } from "@/features/assessments/model";
import type { WorkspaceData, Phase5WorkspaceData } from "@/features/assessments/queries";
import { OrganisationAccessManagement } from "./organisation-access-management";
import { OperationalWorkspace } from "./operational-workspace";
import { PlatformAdminWorkspace } from "./platform-admin-workspace";
import { AssessorManagement } from "./assessor-management";
import { Phase5Workspace } from "./phase5-workspace";
import { AccountSettings } from "./account-settings";
import { ClientAssessments } from "./client-assessments";
import { SetupChecklist } from "./setup-checklist";
import { OrganisationProfilePanel } from "./organisation-profile";
import { OrganisationRaciPanel } from "./organisation-raci";

const operationalSections = [
  "evidence",
  "ai-inventory",
  "model-register",
  "vendors",
  "incidents",
  "remediation",
  "regulations",
  "reports",
];
const platformAdminSections = ["configuration", "users", "audit-logs", "settings"];

export function WorkspacePage({
  role,
  section,
  demo,
  name,
  rows,
  assessmentData,
  phase5Data,
}: {
  role: DashboardRole;
  section: string;
  demo: boolean;
  name?: string;
  rows?: OrganizationRow[];
  assessmentData?: WorkspaceData;
  phase5Data?: Phase5WorkspaceData;
}) {
  const organizations = rows ?? (demo ? demoOrganizations : []);
  const title = pageNames[section] ?? "Workspace";
  return (
    <AppLayout role={role} section={section} demo={demo} {...(name ? { name } : {})}>
      {demo && platformAdminSections.includes(section) ? (
        <Panel title={title}>
          <DemoBanner />
          <Empty
            title="Administrator preview"
            description="Sign in with a platform administrator account to view and manage live platform configuration, users, audit events and settings."
          />
        </Panel>
      ) : section === "users" && !demo && role === "client" && organizations[0] ? (
        <OrganisationAccessManagement
          organizations={organizations.map((org) => ({ id: org.id, name: org.name }))}
        />
      ) : !demo && role === "admin" && platformAdminSections.includes(section) ? (
        <PlatformAdminWorkspace
          section={section as "configuration" | "users" | "audit-logs" | "settings"}
        />
      ) : !demo && role !== "admin" && section === "settings" ? (
        <AccountSettings />
      ) : !demo && role === "admin" && section === "assessors" ? (
        <AssessorManagement />
      ) : section === "history" || section === "simulator" ? (
        !phase5Data ? (
          <Empty
            title="History unavailable"
            description="Assessment history data could not be loaded."
          />
        ) : (
          <Phase5Workspace data={phase5Data} />
        )
      ) : section === "assessments" ? (
        <>
          {(demo || assessmentData?.assessments.some((a) => a.is_demo)) && <DemoBanner />}
          <AssessmentManagement
            data={assessmentData ?? demoWorkspaceForRole(role)}
            role={role}
            demo={demo}
          />
        </>
      ) : section === "control-library" ? (
        <ControlLibrary
          controls={sourceMethodology.controls}
          services={sourceMethodology.services}
        />
      ) : section === "dashboard" ? (
        <>
          {!demo && assessmentData && (
            <div className="mb-6">
              <SetupChecklist data={assessmentData} role={role} />
            </div>
          )}
          {!demo && role === "client" && assessmentData && (
            <div className="mb-6">
              <ClientAssessments data={assessmentData} role={role} />
            </div>
          )}
          <Dashboard role={role} rows={organizations}>
            {!demo && assessmentData && <RoleFocus data={assessmentData} role={role} />}
          </Dashboard>
        </>
      ) : !demo && operationalSections.includes(section) ? (
        <OperationalWorkspace
          section={section}
          organizations={organizations.map((org) => ({ id: org.id, name: org.name }))}
          role={role}
        />
      ) : (
        <>
          <div className="page-heading">
            <div>
              <h1>{title}</h1>
              <p>{demo ? "Demonstration workspace" : "Your workspace"}</p>
            </div>
            {section === "organizations" && !demo && (
              <Button asChild>
                <Link to="/create-organisation">Create organisation</Link>
              </Button>
            )}
          </div>
          {(demo || organizations.some((row) => row.is_demo)) && <DemoBanner />}
          {section === "organizations" ? (
            <>
              <Panel title="Organisations">
                {organizations.length ? (
                  <OrganizationTable rows={organizations} />
                ) : (
                  <Empty
                    title="No organisations yet"
                    description="No organisation records are available to your account."
                  />
                )}
              </Panel>
              {!demo && organizations.length > 0 && (
                <div className="mt-6">
                  <OrganisationProfilePanel
                    organizations={organizations.map((o) => ({ id: o.id, name: o.name }))}
                  />
                </div>
              )}
              {!demo && organizations.length > 0 && (
                <div className="mt-6">
                  <OrganisationRaciPanel
                    organizations={organizations.map((o) => ({ id: o.id, name: o.name }))}
                  />
                </div>
              )}
            </>
          ) : (
            <Empty
              title={`${title} is coming soon`}
              description="This workspace is not available yet. Your existing assessment records are unchanged."
              action={
                <Button variant="outline" asChild>
                  <Link
                    to={demo ? "/demo/$role/$section" : "/$role/$section"}
                    params={{ role, section: "dashboard" }}
                  >
                    Back to dashboard
                  </Link>
                </Button>
              }
            />
          )}
        </>
      )}
    </AppLayout>
  );
}
