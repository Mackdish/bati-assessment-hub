import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { computeBatiAssessment } from "@/features/assessments/data.functions";
import { assessmentWorkspaceQuery, type WorkspaceData } from "@/features/assessments/queries";
import type { ServiceProgress } from "@/features/assessments/scoring-bar";
import { answersSignature, scoreChange } from "@/features/assessments/scoring-bar";
import { Progress } from "./primitives";

type Assessment = WorkspaceData["assessments"][number];

/** How long after the last saved answer the score is recalculated. */
export const RECOMPUTE_DELAY_MS = 2000;

/**
 * The assessment's official BATI score, recalculated by the server shortly after answers are
 * saved (the same engine that produces the results), with how much it moved.
 */
export function useLiveScore(data: WorkspaceData, assessment: Assessment, active: boolean) {
  const evaluations = data.evaluations.filter((e) => e.assessment_id === assessment.id);
  const signature = answersSignature(evaluations as any);
  const run = (data.scoreRuns as any[]).find((r) => r.id === assessment.latest_score_run_id);
  const recompute = useServerFn(computeBatiAssessment);
  const queryClient = useQueryClient();
  const [state, setState] = useState<"idle" | "updating" | "error">("idle");
  const [error, setError] = useState("");
  const seen = useRef(signature);
  useEffect(() => {
    if (!active || signature === seen.current) return;
    seen.current = signature;
    setState("updating");
    const timer = setTimeout(async () => {
      try {
        await recompute({ data: { assessment_id: assessment.id } });
        await queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
        setState("idle");
      } catch (e) {
        setError(e instanceof Error ? e.message : "The score could not be recalculated");
        setState("error");
      }
    }, RECOMPUTE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [signature, active, assessment.id, recompute, queryClient]);
  const score = run?.final_score != null ? Number(run.final_score) : null;
  const previous = useRef(score);
  const [change, setChange] = useState("");
  useEffect(() => {
    if (score !== previous.current) {
      setChange(scoreChange(previous.current, score));
      previous.current = score;
    }
  }, [score]);
  return {
    score,
    trustLevel: (run?.trust_level as string | undefined) ?? "",
    state,
    error,
    change,
  };
}

/**
 * Stays at the top while scoring: overall progress, the live score, a chip per service
 * (select one to show only its controls) and Next unscored.
 */
export function ScoringBar({
  progress,
  services,
  service,
  setService,
  live,
  showScore,
  onNext,
  remaining,
}: {
  progress: { assessed: number; total: number; percent: number };
  services: ServiceProgress[];
  service: string;
  setService: (id: string) => void;
  live: ReturnType<typeof useLiveScore>;
  showScore: boolean;
  onNext: () => void;
  remaining: number;
}) {
  return (
    <section className="scoring-bar" aria-label="Scoring progress">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-48 flex-1">
          <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
            <strong>
              {progress.assessed}/{progress.total} controls resolved
            </strong>
            <span className="text-muted-foreground">{progress.percent}%</span>
          </div>
          <Progress value={progress.percent} />
        </div>
        {showScore && (
          <div className="text-sm" aria-live="polite">
            <span className="text-muted-foreground">BATI now </span>
            {live.score != null ? (
              <>
                <strong className="text-base">{live.score.toFixed(2)}</strong>
                {live.trustLevel && <span> · {live.trustLevel}</span>}
                {live.change && live.state === "idle" && (
                  <span className="ml-2 text-muted-foreground">({live.change})</span>
                )}
              </>
            ) : (
              <strong>not scored yet</strong>
            )}
            {live.state === "updating" && (
              <span className="ml-2 inline-flex items-center gap-1 text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> updating…
              </span>
            )}
            {live.state === "error" && (
              <span className="ml-2 text-destructive" title={live.error}>
                not updated
              </span>
            )}
          </div>
        )}
        {remaining > 0 ? (
          <Button size="sm" onClick={onNext}>
            Next unscored <ArrowRight className="h-4 w-4" aria-hidden />
            <span className="text-xs opacity-80">({remaining} left)</span>
          </Button>
        ) : (
          <span className="inline-flex items-center gap-1 text-sm font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" aria-hidden /> Every control resolved
          </span>
        )}
      </div>
      <div className="scoring-bar-services" role="group" aria-label="Show one service">
        <button
          type="button"
          aria-pressed={!service}
          className={`service-chip ${!service ? "is-active" : ""}`}
          onClick={() => setService("")}
        >
          All
        </button>
        {services.map((s) => (
          <button
            type="button"
            key={s.id}
            title={`${s.name}: ${s.assessed} of ${s.total} resolved`}
            aria-pressed={service === s.id}
            className={`service-chip ${service === s.id ? "is-active" : ""} ${s.done ? "is-done" : ""}`}
            onClick={() => setService(service === s.id ? "" : s.id)}
          >
            {s.done && <CheckCircle2 className="h-3 w-3" aria-hidden />}
            {s.code}{" "}
            <span className="opacity-70">
              {s.assessed}/{s.total}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
