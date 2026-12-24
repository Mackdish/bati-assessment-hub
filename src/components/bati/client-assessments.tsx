import { Link } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { NextStepLine, nextStepFromData } from "./next-step-banner";
import { Button } from "@/components/ui/button";
import type { DashboardRole } from "@/features/bati/model";
import type { WorkspaceData } from "@/features/assessments/queries";
import { completion } from "@/features/assessments/model";
import { Panel, Progress } from "./primitives";

const STAGE_LABELS: Record<string, string> = {
  assessor: "Assessor",
  independent_reviewer: "Independent Reviewer",
  management_attestation: "Management Attestation",
  board_committee: "Board/Committee",
};

export type ClientAssessmentSummary = {
  id: string;
  reference: string;
  organization: string;
  period: string;
  status: string;
  percent: number;
  completed: boolean;
  score: number | null;
  trustLevel: string | null;
  signOffNeeded: boolean;
  released: boolean;
  stageText: string;
};

/** Builds what the institution dashboard shows for each assessment, most urgent first. */
export function summariseAssessments(data: WorkspaceData): ClientAssessmentSummary[] {
  const anyData = data as any;
  return data.assessments
    .map((a: any) => {
      const gate = anyData.releaseGates?.find((g: any) => g?.assessment_id === a.id);
      const run = data.scoreRuns.find((r: any) => r.id === a.latest_score_run_id) as any;
      const completed = a.lifecycle_status === "Completed";
      const released = gate?.release_status === "READY";
      const signOffNeeded = completed && !released && gate?.can_sign_next === true;
      const next = gate?.next_signoff_type ? STAGE_LABELS[gate.next_signoff_type] : undefined;
      const stageText = !completed
        ? "Results are available once the assessment is completed"
        : released
          ? "Formally released: reports can be issued and downloaded"
          : signOffNeeded
            ? `Your ${next ?? ""} sign-off is needed`.replace("  ", " ")
            : next
              ? `Waiting for the ${next} sign-off`
              : "Sign-off in progress";
      return {
        id: a.id,
        reference: a.reference,
        organization: data.organizations.find((o) => o.id === a.organization_id)?.name ?? "",
        period: a.period,
        status: a.lifecycle_status,
        percent: completion(
          data.controls.filter((c: any) => c.methodology_version_id === a.methodology_version_id),
          data.evaluations.filter((e) => e.assessment_id === a.id),
        ).percent,
        completed,
        score: completed && run?.final_score != null ? Number(run.final_score) : null,
        trustLevel: completed ? (run?.trust_level ?? null) : null,
        signOffNeeded,
        released,
        stageText,
        updated: a.updated_at ?? "",
      };
    })
    .sort(
      (x, y) =>
        Number(y.signOffNeeded) - Number(x.signOffNeeded) ||
        Number(y.completed) - Number(x.completed) ||
        String(y.updated).localeCompare(String(x.updated)),
    )
    .map(({ updated: _updated, ...rest }) => rest);
}

/** Institution dashboard: each assessment with one-click access to its results. */
export function ClientAssessments({ data, role }: { data: WorkspaceData; role: DashboardRole }) {
  const items = summariseAssessments(data);
  const issued = useQuery({
    queryKey: ["bati", "issued-report-assessments"],
    queryFn: async () => {
      const r = await (supabase as any)
        .from("bati_issued_reports")
        .select("assessment_id")
        .is("revoked_at", null)
        .limit(1000);
      return new Set<string>((r.data ?? []).map((x: any) => x.assessment_id));
    },
    staleTime: 30000,
  });
  if (!items.length) return null;
  return (
    <Panel title="Your assessments" subtitle="Each assessment shows its next step and who owns it.">
      <ul className="divide-y">
        {items.map((item) => (
          <li
            key={item.id}
            className={`flex flex-wrap items-center justify-between gap-4 p-4 ${item.signOffNeeded ? "bg-primary/5" : ""}`}
          >
            <div className="min-w-[220px] flex-1">
              <p className="font-semibold">
                {item.reference}
                <span className="badge ml-2 align-middle">{item.status}</span>
              </p>
              <p className="text-sm text-muted-foreground">
                {item.organization} · {item.period}
              </p>
              {(() => {
                const step = nextStepFromData(data, item.id, issued.data?.has(item.id) ?? false);
                return step ? <NextStepLine step={step} /> : null;
              })()}
            </div>
            <div className="w-36">
              {item.score != null ? (
                <>
                  <p className="text-2xl font-semibold leading-tight">{item.score.toFixed(1)}</p>
                  <p className="text-xs text-muted-foreground">{item.trustLevel ?? "BATI score"}</p>
                </>
              ) : (
                <>
                  <Progress value={item.percent} />
                  <p className="mt-1 text-xs text-muted-foreground">{item.percent}% assessed</p>
                </>
              )}
            </div>
            <div className="flex gap-2">
              {item.completed ? (
                <Button size="sm" asChild>
                  <Link to="/$role/assessments/$id/results" params={{ role, id: item.id }}>
                    {item.signOffNeeded ? "Review and sign" : "View results"}
                    <ArrowRight />
                  </Link>
                </Button>
              ) : null}
              <Button size="sm" variant="outline" asChild>
                <Link to="/$role/assessments/$id/controls" params={{ role, id: item.id }}>
                  Controls
                </Link>
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
