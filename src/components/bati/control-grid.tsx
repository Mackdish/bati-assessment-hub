import { memo, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { CONTROL_SCALE } from "@/features/assessments/scales";
import { QuickEvidenceDialog } from "./quick-evidence";
import { useBlocker } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, Loader2, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { linkAssessmentControlRegisterRecord } from "@/features/assessments/data.functions";
import { assessmentWorkspaceQuery, type WorkspaceData } from "@/features/assessments/queries";
import {
  RISK_CLASSES,
  completion,
  isResolved,
  type Assessment,
  type Control,
  type Evaluation,
} from "@/features/assessments/model";
import type { EvaluationInput } from "@/features/assessments/model";
import { useEvaluationDraft } from "@/features/assessments/use-evaluation-draft";
import { Progress } from "./primitives";

// The workbook's Assessment Input Form as an editable table: one row per control, with
// Applicable, Score, Evidence ID, Test result, Finding severity, Owner, Due date,
// Primary AI ID, Primary Model ID and Assessor notes. Each row saves on its own.

type Patch = Partial<EvaluationInput>;
type BulkCommand = { id: number; targets: Set<string>; patch: Patch };
type RowState = "saved" | "pending" | "saving" | "error";

const APPLICABILITY = ["Yes", "No", "Not Yet Determined"] as const;
const TEST_RESULTS = ["Pass", "Partial", "Fail", "Not Tested", "N/A"] as const;
const SEVERITIES = ["None", "Low", "Medium", "High", "Critical"] as const;

export function ControlGrid({
  data,
  assessment,
  controls,
  services,
  editable,
  focus,
}: {
  data: WorkspaceData;
  assessment: Assessment;
  /** Controls to show, already filtered. */
  controls: Control[];
  services: { id: string; code: string; name: string }[];
  editable: boolean;
  /** Scroll to this control's row and put the cursor in it (Next unscored). */
  focus?: { id: string; n: number } | null;
}) {
  useEffect(() => {
    if (!focus) return;
    // After the filters that hid the control have been cleared and the row has rendered.
    const frame = requestAnimationFrame(() => {
      const row = document.querySelector<HTMLElement>(`tr[data-control-id="${focus.id}"]`);
      if (!row) return;
      row.scrollIntoView?.({ block: "center", behavior: "smooth" });
      row
        .querySelector<HTMLElement>('[data-col="applicability"], [data-col="score"]')
        ?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [focus]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [command, setCommand] = useState<BulkCommand | null>(null);
  const [evidenceFor, setEvidenceFor] = useState<Control | null>(null);
  const addEvidence = useMemo(() => (c: Control) => setEvidenceFor(c), []);
  const [states, setStates] = useState<Record<string, RowState>>({});
  const reportState = useMemo(
    () => (controlId: string, state: RowState) =>
      setStates((s) => {
        // Rows start saved: only changes from that are recorded, so mounting 120 rows
        // does not re-render the table 120 times.
        if ((s[controlId] ?? "saved") === state) return s;
        const next = { ...s };
        if (state === "saved") delete next[controlId];
        else next[controlId] = state;
        return next;
      }),
    [],
  );
  const unsaved = Object.values(states).filter((s) => s === "pending" || s === "saving").length;
  const failed = Object.values(states).filter((s) => s === "error").length;
  const blocker = useBlocker({
    shouldBlockFn: () => unsaved > 0,
    enableBeforeUnload: unsaved > 0,
    withResolver: true,
  });

  // Stable lists, so rows that did not change are not re-rendered.
  const evaluations = useMemo(
    () => data.evaluations.filter((e) => e.assessment_id === assessment.id),
    [data.evaluations, assessment.id],
  );
  const evidence = useMemo(
    () =>
      (data.evidenceRecords as any[]).filter(
        (r) =>
          r.assessment_id === assessment.id && r.organization_id === assessment.organization_id,
      ),
    [data.evidenceRecords, assessment.id, assessment.organization_id],
  );
  const aiSystems = useMemo(
    () => (data.aiSystems as any[]).filter((r) => r.organization_id === assessment.organization_id),
    [data.aiSystems, assessment.organization_id],
  );
  const models = useMemo(
    () => (data.models as any[]).filter((r) => r.organization_id === assessment.organization_id),
    [data.models, assessment.organization_id],
  );
  const toConfirm = controls.filter(
    (c) =>
      (evaluations.find((e) => e.control_id === c.id) as Evaluation | undefined)
        ?.needs_confirmation,
  );
  const links = useMemo(
    () => (data.registerLinks as any[]).filter((l) => l.assessment_id === assessment.id),
    [data.registerLinks, assessment.id],
  );
  const groups = services
    .map((s) => ({ service: s, rows: controls.filter((c) => c.service_id === s.id) }))
    .filter((g) => g.rows.length);
  const visibleIds = controls.map((c) => c.id);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selected.has(id));
  const toggle = useMemo(
    () => (id: string) =>
      setSelected((s) => {
        const next = new Set(s);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    [],
  );

  const table = useRef<HTMLTableElement>(null);
  /** Enter moves to the same column in the next row (Shift+Enter: previous row). */
  function onKeyDown(e: KeyboardEvent<HTMLTableElement>) {
    if (e.key !== "Enter" || e.altKey || e.ctrlKey || e.metaKey) return;
    const cell = e.target as HTMLElement;
    const column = cell.dataset["col"];
    const row = cell.closest("tr")?.dataset["row"];
    if (!column || row === undefined) return;
    e.preventDefault();
    const next = table.current?.querySelector<HTMLElement>(
      `tr[data-row="${Number(row) + (e.shiftKey ? -1 : 1)}"] [data-col="${column}"]`,
    );
    next?.focus();
  }

  let rowIndex = 0;
  return (
    <section aria-label="Control input table" className="space-y-3">
      {blocker.status === "blocked" && (
        <div className="assessment-modal-backdrop">
          <section
            className="assessment-modal compact"
            role="dialog"
            aria-modal="true"
            aria-label="Unsaved changes"
          >
            <h2 className="mb-2 text-xl font-semibold">Changes are still saving</h2>
            <p className="mb-4 text-sm text-muted-foreground">
              {unsaved} row{unsaved === 1 ? " is" : "s are"} still saving. Wait a moment, or leave
              and lose those changes.
            </p>
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => blocker.reset()}>
                Stay
              </Button>
              <Button variant="destructive" onClick={() => blocker.proceed()}>
                Leave anyway
              </Button>
            </div>
          </section>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span role="status" className={failed ? "text-destructive" : "text-muted-foreground"}>
          {failed
            ? `${failed} row${failed === 1 ? "" : "s"} not saved — see the red rows`
            : unsaved
              ? `Saving ${unsaved} row${unsaved === 1 ? "" : "s"}…`
              : "All changes saved"}
        </span>
        <span className="text-xs text-muted-foreground">
          Tab moves across, Enter moves down. Each row saves automatically.
        </span>
        {toConfirm.length > 0 && (
          <span className="ml-auto flex items-center gap-2 rounded-md bg-amber-100 px-2 py-1 text-xs text-amber-900">
            {toConfirm.length} answer{toConfirm.length === 1 ? "" : "s"} copied from the previous
            assessment to confirm. Changing a row confirms it.
            {editable && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  setCommand({
                    id: Date.now(),
                    targets: new Set(toConfirm.map((c) => c.id)),
                    patch: { needs_confirmation: false },
                  })
                }
              >
                Confirm all {toConfirm.length} shown
              </Button>
            )}
          </span>
        )}
      </div>
      {evidenceFor && (
        <QuickEvidenceDialog
          assessment={assessment}
          control={evidenceFor}
          existingReferences={(data.evidenceRecords as any[])
            .filter((r) => r.organization_id === assessment.organization_id)
            .map((r) => r.reference)}
          close={() => setEvidenceFor(null)}
          created={(id) =>
            setCommand({
              id: Date.now(),
              targets: new Set([evidenceFor.id]),
              patch: { evidence_id: id },
            })
          }
        />
      )}
      {editable && selected.size > 0 && (
        <BulkBar
          count={selected.size}
          evidence={evidence}
          apply={(patch) => setCommand({ id: Date.now(), targets: new Set(selected), patch })}
          clear={() => setSelected(new Set())}
        />
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table
          ref={table}
          className="control-grid w-full min-w-[1500px] text-sm"
          onKeyDown={onKeyDown}
        >
          <thead>
            <tr>
              <th className="w-8">
                {editable && (
                  <input
                    type="checkbox"
                    aria-label="Select all shown controls"
                    checked={allSelected}
                    onChange={() => setSelected(allSelected ? new Set() : new Set(visibleIds))}
                  />
                )}
              </th>
              <th>Control</th>
              <th>Risk class</th>
              <th>Applicable*</th>
              <th>Score (0–4)*</th>
              <th>Evidence ID</th>
              <th>Test result</th>
              <th>Finding severity</th>
              <th>Owner</th>
              <th>Due date</th>
              <th>Primary AI ID</th>
              <th>Primary Model ID</th>
              <th>Assessor notes</th>
              <th className="w-6" aria-label="Save status" />
            </tr>
          </thead>
          {groups.map(({ service, rows }) => {
            const p = completion(rows, evaluations);
            return (
              <tbody key={service.id}>
                <tr className="control-grid-group">
                  <td colSpan={14}>
                    <div className="flex items-center gap-3">
                      <strong>
                        {service.code} · {service.name}
                      </strong>
                      <span className="text-xs text-muted-foreground">
                        {p.assessed}/{p.total} resolved
                      </span>
                      <div className="w-40">
                        <Progress value={p.percent} />
                      </div>
                    </div>
                  </td>
                </tr>
                {rows.map((control) => (
                  <GridRow
                    key={control.id}
                    index={rowIndex++}
                    evaluation={evaluations.find((e) => e.control_id === control.id)}
                    assessment={assessment}
                    control={control}
                    evidence={evidence}
                    aiSystems={aiSystems}
                    models={models}
                    links={links}
                    editable={editable}
                    selected={selected.has(control.id)}
                    toggle={toggle}
                    command={command}
                    reportState={reportState}
                    addEvidence={addEvidence}
                  />
                ))}
              </tbody>
            );
          })}
        </table>
        {!controls.length && (
          <p className="p-5 text-sm text-muted-foreground">No controls match the filters.</p>
        )}
      </div>
    </section>
  );
}

function BulkBar({
  count,
  evidence,
  apply,
  clear,
}: {
  count: number;
  evidence: any[];
  apply: (patch: Patch) => void;
  clear: () => void;
}) {
  const [owner, setOwner] = useState("");
  const [due, setDue] = useState("");
  return (
    <div
      className="flex flex-wrap items-end gap-3 rounded-lg border bg-secondary/60 p-3 text-sm"
      role="region"
      aria-label="Bulk actions"
    >
      <strong className="self-center">{count} selected</strong>
      <label className="field">
        Applicable
        <select
          value=""
          onChange={(e) => {
            const v = e.target.value as Patch["applicability"];
            if (v) apply(v === "Yes" ? { applicability: v } : { applicability: v, score: null });
          }}
        >
          <option value="">Set…</option>
          {APPLICABILITY.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Owner
        <span className="flex gap-1">
          <input value={owner} maxLength={200} onChange={(e) => setOwner(e.target.value)} />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!owner.trim()}
            onClick={() => apply({ control_owner: owner.trim() })}
          >
            Set
          </Button>
        </span>
      </label>
      <label className="field">
        Due date
        <span className="flex gap-1">
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={!due}
            onClick={() => apply({ due_date: due })}
          >
            Set
          </Button>
        </span>
      </label>
      <label className="field">
        Evidence
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) apply({ evidence_id: e.target.value });
          }}
        >
          <option value="">Link…</option>
          {evidence.map((r) => (
            <option key={r.id} value={r.id}>
              {r.reference} · {r.title}
            </option>
          ))}
        </select>
      </label>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => apply({ needs_confirmation: false })}
      >
        Confirm copied answers
      </Button>
      <Button type="button" size="sm" variant="ghost" onClick={clear}>
        Clear selection
      </Button>
    </div>
  );
}

const GridRow = memo(function GridRow({
  index,
  evaluation,
  assessment,
  control,
  evidence,
  aiSystems,
  models,
  links,
  editable,
  selected,
  toggle,
  command,
  reportState,
  addEvidence,
}: {
  index: number;
  evaluation: WorkspaceData["evaluations"][number] | undefined;
  assessment: Assessment;
  control: Control;
  evidence: any[];
  aiSystems: any[];
  models: any[];
  links: any[];
  editable: boolean;
  selected: boolean;
  toggle: (id: string) => void;
  command: BulkCommand | null;
  reportState: (controlId: string, state: RowState) => void;
  addEvidence: (control: Control) => void;
}) {
  const { draft, update, state, error } = useEvaluationDraft(
    assessment.id,
    control.id,
    evaluation,
    editable,
  );
  useEffect(() => reportState(control.id, state), [control.id, state, reportState]);
  // Bulk actions reach each selected row through its own save queue.
  const applied = useRef<number | null>(null);
  useEffect(() => {
    if (!command || applied.current === command.id || !command.targets.has(control.id)) return;
    applied.current = command.id;
    if (
      command.patch.evidence_id === undefined ||
      command.targets.size === 1 ||
      draft.applicability !== "No"
    )
      update(command.patch);
  }, [command, control.id, draft.applicability, update]);

  const linkRecord = useServerFn(linkAssessmentControlRegisterRecord);
  const client = useQueryClient();
  const [linkError, setLinkError] = useState("");
  const linked = (type: string) =>
    links
      .filter((l) => l.control_id === control.id && l.entity_type === type)
      .map((l) => l.entity_id);
  async function addLink(type: "ai_system" | "model", id: string) {
    setLinkError("");
    try {
      await linkRecord({
        data: {
          assessment_id: assessment.id,
          control_id: control.id,
          entity_type: type,
          entity_id: id,
        },
      });
      await client.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
    } catch (e) {
      setLinkError(e instanceof Error ? e.message : "Unable to link");
    }
  }

  const resolved = isResolved({ ...draft, id: "", revision: 0 } as any);
  const scoreMissing = draft.applicability === "Yes" && draft.score === null;
  const ro = !editable;
  return (
    <tr
      data-row={index}
      data-control-id={control.id}
      className={`${error || linkError ? "control-grid-error" : ""} ${selected ? "control-grid-selected" : ""}`}
    >
      <td>
        {editable && (
          <input
            type="checkbox"
            aria-label={`Select ${control.control_id}`}
            checked={selected}
            onChange={() => toggle(control.id)}
          />
        )}
      </td>
      <th scope="row" className="min-w-[260px] max-w-[340px] text-left font-normal">
        <span className="flex items-center gap-1 font-semibold">
          {control.control_id}
          {resolved && !draft.needs_confirmation ? (
            <CheckCircle2 size={13} className="text-success" aria-label="Resolved" />
          ) : null}
          {draft.needs_confirmation && (
            <span className="ml-1 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 text-[11px] font-medium text-amber-900">
              To confirm
              {!ro && (
                <button
                  type="button"
                  className="font-bold"
                  aria-label={`Confirm ${control.control_id}`}
                  title="Confirm the copied answer"
                  onClick={() => update({ needs_confirmation: false })}
                >
                  ✓
                </button>
              )}
            </span>
          )}
        </span>
        <span className="line-clamp-2 text-xs text-muted-foreground" title={control.requirement}>
          {control.requirement}
        </span>
      </th>
      <td className="whitespace-nowrap text-xs">
        <span className="flex items-center gap-1">
          {control.critical && (
            <ShieldAlert
              size={12}
              className="inline text-amber-700"
              aria-label="Critical control"
            />
          )}
          <select
            data-col="risk"
            aria-label={`${control.control_id} risk class`}
            title="Risk class for this assessment (sets the control's weight)"
            disabled={ro}
            value={draft.risk_class}
            onChange={(e) =>
              update({ risk_class: e.target.value as EvaluationInput["risk_class"] })
            }
          >
            <option value="">{control.risk_class} (default)</option>
            {RISK_CLASSES.filter((r) => r !== control.risk_class).map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </span>
      </td>
      <td>
        <select
          data-col="applicability"
          aria-label={`${control.control_id} applicable`}
          disabled={ro}
          value={draft.applicability}
          onChange={(e) => {
            const v = e.target.value as EvaluationInput["applicability"];
            update(v === "Yes" ? { applicability: v } : { applicability: v, score: null });
          }}
        >
          {APPLICABILITY.map((v) => (
            <option key={v} value={v}>
              {v === "Not Yet Determined" ? "Not decided" : v}
            </option>
          ))}
        </select>
      </td>
      <td>
        <select
          data-col="score"
          aria-label={`${control.control_id} score`}
          aria-invalid={scoreMissing || undefined}
          className={scoreMissing ? "control-grid-missing" : ""}
          disabled={ro || draft.applicability !== "Yes"}
          value={draft.score ?? ""}
          onChange={(e) => update({ score: e.target.value === "" ? null : Number(e.target.value) })}
        >
          <option value="">–</option>
          {CONTROL_SCALE.map((v) => (
            <option key={v.score} value={v.score}>
              {v.score} · {v.label}
            </option>
          ))}
        </select>
      </td>
      <td>
        <span className="flex items-center gap-1">
          <select
            data-col="evidence"
            className="min-w-[110px]"
            aria-label={`${control.control_id} evidence`}
            disabled={ro}
            value={draft.evidence_id}
            onChange={(e) => update({ evidence_id: e.target.value })}
          >
            <option value="">–</option>
            {evidence.map((r) => (
              <option key={r.id} value={r.id}>
                {r.reference}
              </option>
            ))}
          </select>
          {!ro && (
            <button
              type="button"
              className="rounded px-1 text-base leading-none text-primary hover:bg-secondary"
              aria-label={`Add evidence for ${control.control_id}`}
              title="Add evidence for this control"
              onClick={() => addEvidence(control)}
            >
              +
            </button>
          )}
        </span>
      </td>
      <td>
        <select
          data-col="test"
          aria-label={`${control.control_id} test result`}
          disabled={ro}
          value={draft.test_result}
          onChange={(e) =>
            update({ test_result: e.target.value as EvaluationInput["test_result"] })
          }
        >
          {TEST_RESULTS.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </td>
      <td>
        <select
          data-col="severity"
          aria-label={`${control.control_id} finding severity`}
          disabled={ro}
          value={draft.finding_severity}
          onChange={(e) =>
            update({ finding_severity: e.target.value as EvaluationInput["finding_severity"] })
          }
        >
          {SEVERITIES.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </td>
      <td>
        <input
          data-col="owner"
          aria-label={`${control.control_id} owner`}
          disabled={ro}
          maxLength={200}
          value={draft.control_owner}
          onChange={(e) => update({ control_owner: e.target.value })}
        />
      </td>
      <td>
        <input
          data-col="due"
          type="date"
          aria-label={`${control.control_id} due date`}
          disabled={ro}
          value={draft.due_date}
          onChange={(e) => update({ due_date: e.target.value })}
        />
      </td>
      <td>
        <LinkCell
          col="ai"
          label={`${control.control_id} primary AI ID`}
          records={aiSystems}
          linked={linked("ai_system")}
          disabled={ro}
          add={(id) => void addLink("ai_system", id)}
        />
      </td>
      <td>
        <LinkCell
          col="model"
          label={`${control.control_id} primary model ID`}
          records={models}
          linked={linked("model")}
          disabled={ro}
          add={(id) => void addLink("model", id)}
        />
      </td>
      <td>
        <input
          data-col="notes"
          aria-label={`${control.control_id} assessor notes`}
          disabled={ro}
          maxLength={10000}
          className="min-w-[200px]"
          value={draft.assessor_notes}
          onChange={(e) => update({ assessor_notes: e.target.value })}
          title={draft.assessor_notes}
        />
      </td>
      <td title={error || linkError || state}>
        {state === "saving" || state === "pending" ? (
          <Loader2 size={14} className="animate-spin text-muted-foreground" aria-label="Saving" />
        ) : error || linkError ? (
          <AlertCircle
            size={14}
            className="text-destructive"
            aria-label={`Not saved: ${error || linkError}`}
          />
        ) : null}
      </td>
    </tr>
  );
});

/** Linked register records as references, plus a picker to link another. */
function LinkCell({
  col,
  label,
  records,
  linked,
  disabled,
  add,
}: {
  col: string;
  label: string;
  records: any[];
  linked: string[];
  disabled: boolean;
  add: (id: string) => void;
}) {
  const refs = records.filter((r) => linked.includes(r.id)).map((r) => r.reference);
  const available = records.filter((r) => !linked.includes(r.id));
  return (
    <span className="flex items-center gap-1">
      {refs.length > 0 && (
        <span className="whitespace-nowrap text-xs font-medium">{refs.join(", ")}</span>
      )}
      {!disabled && available.length > 0 && (
        <select
          data-col={col}
          aria-label={label}
          value=""
          onChange={(e) => e.target.value && add(e.target.value)}
        >
          <option value="">{refs.length ? "+" : "–"}</option>
          {available.map((r) => (
            <option key={r.id} value={r.id}>
              {r.reference} · {r.title}
            </option>
          ))}
        </select>
      )}
      {!refs.length && (disabled || !available.length) && (
        <span className="text-xs text-muted-foreground">–</span>
      )}
    </span>
  );
}
