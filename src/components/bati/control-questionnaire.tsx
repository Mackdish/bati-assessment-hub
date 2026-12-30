import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WorkspaceData } from "@/features/assessments/queries";
import {
  completion,
  isResolved,
  type Assessment,
  type Control,
} from "@/features/assessments/model";
import { CONTROL_SCALE } from "@/features/assessments/scales";
import { useEvaluationDraft } from "@/features/assessments/use-evaluation-draft";
import { Progress } from "./primitives";
import { QuickEvidenceDialog } from "./quick-evidence";

// Guided questions: one control at a time, in plain language, with the workbook's
// score meanings as large buttons. For occasional contributors; assessors use the table.

export function ControlQuestionnaire({
  data,
  assessment,
  controls,
  services,
  editable,
  focus,
}: {
  data: WorkspaceData;
  assessment: Assessment;
  controls: Control[];
  services: { id: string; code: string; name: string }[];
  editable: boolean;
  /** Show this control's question (Next unscored). */
  focus?: { id: string; n: number } | null;
}) {
  const evaluations = data.evaluations.filter((e) => e.assessment_id === assessment.id);
  const firstOpen = controls.findIndex(
    (c) => !isResolved(evaluations.find((e) => e.control_id === c.id)),
  );
  const [index, setIndex] = useState(Math.max(0, firstOpen));
  useEffect(() => {
    if (index >= controls.length) setIndex(Math.max(0, controls.length - 1));
  }, [controls.length, index]);
  useEffect(() => {
    if (!focus) return;
    const at = controls.findIndex((c) => c.id === focus.id);
    if (at >= 0) setIndex(at);
    // Only when asked to move, not whenever the list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);
  const control = controls[index];
  if (!control)
    return <p className="text-sm text-muted-foreground">No controls match the filters.</p>;
  const service = services.find((s) => s.id === control.service_id);
  const inService = controls.filter((c) => c.service_id === control.service_id);
  const p = completion(inService, evaluations);
  return (
    <section aria-label="Guided questions" className="rounded-lg border bg-card p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-[220px] flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {service?.code} · {service?.name}
          </p>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            <div className="w-40">
              <Progress value={p.percent} />
            </div>
            {p.assessed} of {p.total} answered in this service
          </div>
        </div>
        <span className="text-sm text-muted-foreground">
          Question {index + 1} of {controls.length}
        </span>
      </div>
      <Question
        key={control.id}
        data={data}
        assessment={assessment}
        control={control}
        editable={editable}
        onDone={() => setIndex((i) => Math.min(controls.length - 1, i + 1))}
      />
      <div className="mt-5 flex justify-between gap-2">
        <Button variant="outline" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
          <ArrowLeft /> Back
        </Button>
        <Button
          variant="outline"
          disabled={index >= controls.length - 1}
          onClick={() => setIndex((i) => i + 1)}
        >
          Skip for now <ArrowRight />
        </Button>
      </div>
    </section>
  );
}

function Question({
  data,
  assessment,
  control,
  editable,
  onDone,
}: {
  data: WorkspaceData;
  assessment: Assessment;
  control: Control;
  editable: boolean;
  onDone: () => void;
}) {
  const evaluation = data.evaluations.find(
    (e) => e.assessment_id === assessment.id && e.control_id === control.id,
  );
  const { draft, update, flush, state, error } = useEvaluationDraft(
    assessment.id,
    control.id,
    evaluation,
    editable,
  );
  const [addingEvidence, setAddingEvidence] = useState(false);
  const evidence = (data.evidenceRecords as any[]).filter(
    (r) => r.assessment_id === assessment.id && r.organization_id === assessment.organization_id,
  );
  const ready =
    draft.applicability === "No" || (draft.applicability === "Yes" && draft.score !== null);
  async function next() {
    // Saving a copied answer as it is confirms it.
    if (draft.needs_confirmation) update({ needs_confirmation: false });
    await new Promise((r) => setTimeout(r, 0));
    if (await flush()) onDone();
  }
  return (
    <div className="space-y-5">
      <div>
        <p className="flex items-center gap-2 text-sm font-semibold">
          {control.control_id}
          {control.critical && (
            <span className="badge review">
              <ShieldAlert size={12} /> Critical control
            </span>
          )}
          {isResolved(evaluation) && <CheckCircle2 size={15} className="text-success" />}
        </p>
        <h2 className="mt-1 text-xl font-semibold leading-snug">{control.requirement}</h2>
        {draft.needs_confirmation && (
          <p className="mt-2 rounded-md bg-amber-100 p-2 text-sm text-amber-900">
            These answers were copied from the previous assessment. Check them and change anything
            that is different; Save and next confirms them.
          </p>
        )}
        <p className="mt-2 text-sm text-muted-foreground">
          <strong>Evidence expected:</strong> {control.minimum_evidence}
        </p>
      </div>

      <fieldset disabled={!editable} className="space-y-2">
        <legend className="text-sm font-medium">
          1. Does this control apply to your organisation?
        </legend>
        <div className="flex gap-2">
          {(["Yes", "No"] as const).map((v) => (
            <Button
              key={v}
              type="button"
              variant={draft.applicability === v ? "default" : "outline"}
              aria-pressed={draft.applicability === v}
              onClick={() =>
                update(v === "Yes" ? { applicability: v } : { applicability: v, score: null })
              }
            >
              {v === "Yes" ? "Yes, it applies" : "No, not applicable"}
            </Button>
          ))}
        </div>
      </fieldset>

      {draft.applicability === "Yes" && (
        <fieldset disabled={!editable} className="space-y-2">
          <legend className="text-sm font-medium">2. How well is it in place today?</legend>
          <div className="grid gap-2 sm:grid-cols-5">
            {CONTROL_SCALE.map((s) => (
              <button
                key={s.score}
                type="button"
                aria-pressed={draft.score === s.score}
                className={`rounded-lg border p-3 text-left transition-colors ${
                  draft.score === s.score
                    ? "border-primary bg-primary/10 ring-2 ring-primary"
                    : "hover:bg-secondary"
                }`}
                onClick={() => update({ score: s.score })}
              >
                <span className="block text-2xl font-semibold">{s.score}</span>
                <span className="block text-xs text-muted-foreground">{s.label}</span>
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {draft.applicability === "Yes" && (
        <fieldset disabled={!editable} className="space-y-2">
          <legend className="text-sm font-medium">3. Which evidence shows this? (optional)</legend>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Evidence"
              className="rounded-md border bg-background p-2 text-sm"
              value={draft.evidence_id}
              onChange={(e) => update({ evidence_id: e.target.value })}
            >
              <option value="">No evidence linked</option>
              {evidence.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.reference} · {r.title}
                </option>
              ))}
            </select>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setAddingEvidence(true)}
            >
              Add new evidence
            </Button>
          </div>
          {addingEvidence && (
            <QuickEvidenceDialog
              assessment={assessment}
              control={control}
              existingReferences={(data.evidenceRecords as any[])
                .filter((r) => r.organization_id === assessment.organization_id)
                .map((r) => r.reference)}
              close={() => setAddingEvidence(false)}
              created={(id) => update({ evidence_id: id })}
            />
          )}
        </fieldset>
      )}

      <fieldset disabled={!editable} className="space-y-2">
        <legend className="text-sm font-medium">Notes (optional)</legend>
        <textarea
          aria-label="Notes"
          rows={3}
          maxLength={10000}
          className="w-full rounded-md border bg-background p-2 text-sm"
          value={draft.assessor_notes}
          onChange={(e) => update({ assessor_notes: e.target.value })}
        />
      </fieldset>

      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="flex items-center justify-end gap-3">
        {editable && (
          <span role="status" className="text-xs text-muted-foreground">
            {state === "saving"
              ? "Saving…"
              : state === "saved"
                ? "Saved"
                : state === "error"
                  ? "Not saved"
                  : ""}
          </span>
        )}
        {editable && (
          <Button type="button" disabled={!ready || state === "saving"} onClick={() => void next()}>
            Save and next <ArrowRight />
          </Button>
        )}
      </div>
    </div>
  );
}
