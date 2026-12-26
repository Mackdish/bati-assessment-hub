import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CheckCircle2, Clock, OctagonAlert, PenLine } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import type { DashboardRole } from "@/features/bati/model";
import type { WorkspaceData } from "@/features/assessments/queries";
import { completion } from "@/features/assessments/model";
import { nextStepFor, type NextStep } from "@/features/assessments/next-step";

/** The next step for one assessment, from the workspace data. */
export function nextStepFromData(
  data: WorkspaceData,
  assessmentId: string,
  reportsIssued = false,
): NextStep | null {
  const a = data.assessments.find((x) => x.id === assessmentId) as any;
  if (!a) return null;
  const leadId = data.assignments.find((x) => x.assessment_id === a.id && x.is_lead)?.assessor_id;
  const progress = completion(
    data.controls.filter((c: any) => c.methodology_version_id === a.methodology_version_id),
    data.evaluations.filter((e) => e.assessment_id === a.id),
  );
  return nextStepFor({
    status: a.lifecycle_status,
    paused: a.paused,
    remaining: progress.outstanding,
    toConfirm: data.evaluations.filter(
      (e) => e.assessment_id === a.id && (e as { needs_confirmation?: boolean }).needs_confirmation,
    ).length,
    leadName: leadId
      ? (data.profiles.find((p) => p.id === leadId)?.display_name ?? "the lead")
      : null,
    canScore: data.assignments.some(
      (x) => x.assessment_id === a.id && x.assessor_id === data.userId,
    ),
    gate: ((data as any).releaseGates ?? []).find((g: any) => g?.assessment_id === a.id),
    reportsIssued,
  });
}

const TONES = {
  action: { icon: PenLine, cls: "border-primary/40 bg-primary/5" },
  waiting: { icon: Clock, cls: "border-border bg-secondary/60" },
  blocked: { icon: OctagonAlert, cls: "border-amber-300 bg-amber-50" },
  done: { icon: CheckCircle2, cls: "border-emerald-300 bg-emerald-50" },
} as const;

/** Where a next-step button goes. */
function StepAction({
  step,
  role,
  assessmentId,
}: {
  step: NextStep;
  role: DashboardRole;
  assessmentId: string;
}) {
  if (!step.action) return null;
  const { label, target } = step.action;
  const link =
    target === "controls" ? (
      <Link to="/$role/assessments/$id/controls" params={{ role, id: assessmentId }}>
        {label} <ArrowRight />
      </Link>
    ) : target === "results" ? (
      <Link to="/$role/assessments/$id/results" params={{ role, id: assessmentId }}>
        {label} <ArrowRight />
      </Link>
    ) : (
      <Link to="/$role/$section" params={{ role, section: target }}>
        {label} <ArrowRight />
      </Link>
    );
  return (
    <Button size="sm" variant={step.tone === "action" ? "default" : "outline"} asChild>
      {link}
    </Button>
  );
}

/** Compact next step, for lists. */
export function NextStepLine({ step }: { step: NextStep }) {
  const { icon: Icon } = TONES[step.tone];
  return (
    <p
      className={`mt-1 flex items-center gap-1.5 text-sm ${step.tone === "action" ? "font-medium text-primary" : "text-muted-foreground"}`}
    >
      <Icon size={14} aria-hidden />
      <span>
        Next: {step.title}
        {step.owner ? ` · ${step.owner}` : ""}
      </span>
    </p>
  );
}

/** "What's next" banner at the top of an assessment's pages. */
export function NextStepBanner({
  data,
  assessmentId,
  role,
  hideAction,
}: {
  data: WorkspaceData;
  assessmentId: string;
  role: DashboardRole;
  /** Hide the button when it would link to the page already open. */
  hideAction?: "controls" | "results";
}) {
  const reports = useQuery({
    queryKey: ["bati", "issued-report-count", assessmentId],
    queryFn: async () => {
      const r = await (supabase as any)
        .from("bati_issued_reports")
        .select("id", { count: "exact", head: true })
        .eq("assessment_id", assessmentId)
        .is("revoked_at", null);
      return r.error ? 0 : (r.count ?? 0);
    },
    staleTime: 30000,
  });
  const step = nextStepFromData(data, assessmentId, (reports.data ?? 0) > 0);
  if (!step) return null;
  const { icon: Icon, cls } = TONES[step.tone];
  const showAction = step.action && step.action.target !== hideAction;
  return (
    <section
      aria-label="What's next"
      className={`mb-6 flex flex-wrap items-center gap-3 rounded-lg border p-4 ${cls}`}
    >
      <Icon size={20} aria-hidden className="shrink-0" />
      <div className="min-w-[220px] flex-1">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          What&apos;s next
        </p>
        <p className="font-semibold">{step.title}</p>
        <p className="text-sm text-muted-foreground">
          {step.detail}
          {step.owner ? ` Owner: ${step.owner}.` : ""}
        </p>
      </div>
      {showAction && <StepAction step={step} role={role} assessmentId={assessmentId} />}
    </section>
  );
}
