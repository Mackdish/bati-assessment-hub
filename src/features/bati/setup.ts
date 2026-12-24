// The organisation administrator's getting-started steps, in the order the work is done.
import { completion } from "@/features/assessments/model";

export type SetupCounts = {
  profileComplete: boolean;
  teamInvited: boolean;
  regulationsLoaded: boolean;
  aiSystemsAdded: boolean;
  reportsIssued: boolean;
};
export type SetupStep = {
  key: string;
  title: string;
  detail: string;
  cta: string;
  section: string;
  assessmentId?: string;
  done: boolean;
};

type Data = {
  assessments: any[];
  controls: any[];
  evaluations: any[];
  releaseGates?: any[];
};

export function setupSteps(data: Data, orgId: string, counts: SetupCounts): SetupStep[] {
  const mine = data.assessments.filter((a) => a.organization_id === orgId);
  const latest = [...mine].sort((a, b) =>
    String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? "")),
  )[0];
  const scored = mine.some((a) => {
    const p = completion(
      data.controls.filter((c) => c.methodology_version_id === a.methodology_version_id),
      data.evaluations.filter((e) => e.assessment_id === a.id),
    );
    return p.total > 0 && p.outstanding === 0;
  });
  const signedOff = (data.releaseGates ?? []).some(
    (g) => g && mine.some((a) => a.id === g.assessment_id) && g.release_status === "READY",
  );
  return [
    {
      key: "profile",
      title: "Complete your client profile",
      detail: "Legal name, regulators and head office appear on your reports.",
      cta: "Open profile",
      section: "organizations",
      done: counts.profileComplete,
    },
    {
      key: "team",
      title: "Invite your team",
      detail: "Add assessors, a reviewer, a management attestor and a board signer.",
      cta: "Invite people",
      section: "organizations",
      done: counts.teamInvited,
    },
    {
      key: "regulations",
      title: "Load the regulatory library",
      detail: "Adds the 11 CBK, ODPC and ISO mappings, linked to their controls.",
      cta: "Open regulatory mapping",
      section: "regulations",
      done: counts.regulationsLoaded,
    },
    {
      key: "ai",
      title: "Register your AI systems",
      detail: "List the AI systems in scope; add their models in the model register.",
      cta: "Open AI inventory",
      section: "ai-inventory",
      done: counts.aiSystemsAdded,
    },
    {
      key: "assessment",
      title: "Create your first assessment",
      detail: "Choose the period, sector and lead assessor.",
      cta: "New assessment",
      section: "assessments",
      done: mine.length > 0,
    },
    {
      key: "score",
      title: "Score the controls",
      detail: "Score each applicable control and link evidence, or import a spreadsheet.",
      cta: "Score controls",
      section: latest ? "controls" : "assessments",
      assessmentId: latest?.id,
      done: scored,
    },
    {
      key: "signoff",
      title: "Collect the four sign-offs",
      detail: "Assessor, independent reviewer, management and board, in that order.",
      cta: "Open results",
      section: latest ? "results" : "assessments",
      assessmentId: latest?.id,
      done: signedOff,
    },
    {
      key: "reports",
      title: "Issue your reports",
      detail: "Board Report, Assessment Report and Trust Passport, each with a verification code.",
      cta: "Open results",
      section: latest ? "results" : "assessments",
      assessmentId: latest?.id,
      done: counts.reportsIssued,
    },
  ];
}
