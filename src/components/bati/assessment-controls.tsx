import { useEffect, useRef, useState } from "react";
import { readOnlyReason } from "@/features/assessments/read-only";
import { CONTROL_SCALE } from "@/features/assessments/scales";
import { ControlQuestionnaire } from "./control-questionnaire";
import { QuickEvidenceDialog } from "./quick-evidence";
import { ControlGrid } from "./control-grid";
import {
  CONTROL_VIEWS,
  inView,
  nextUnresolved,
  shortcutFor,
  type ControlView,
} from "@/features/assessments/scoring-flow";
import { NextStepBanner } from "./next-step-banner";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useBlocker } from "@tanstack/react-router";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Save,
  RefreshCw,
  LockKeyhole,
  CheckCircle2,
  Clock,
  ShieldAlert,
  SkipForward,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  RISK_CLASSES,
  completion,
  evaluationSchema,
  isResolved,
  type Assessment,
  type Control,
} from "@/features/assessments/model";
import { assessmentWorkspaceQuery, type WorkspaceData } from "@/features/assessments/queries";
import { linkAssessmentControlRegisterRecord } from "@/features/assessments/data.functions";
import { buildControlLinkage } from "@/features/assessments/operational";
import { sectorMultiplierFor } from "@/features/assessments/scoring";
import { useEvaluationDraft } from "@/features/assessments/use-evaluation-draft";
import type { DashboardRole } from "@/features/bati/model";
import { AppLayout } from "./layout";
import { DemoBanner, Empty, Panel, Progress } from "./primitives";
import { AssessmentScoringPanel } from "./scoring-panel";

export function AssessmentControls({
  data,
  assessment,
  role,
  demo,
}: {
  data: WorkspaceData;
  assessment: Assessment;
  role: DashboardRole;
  demo: boolean;
}) {
  const controls = data.controls.filter(
    (c) => c.methodology_version_id === assessment.methodology_version_id,
  );
  const services = data.services.filter(
    (s) => s.methodology_version_id === assessment.methodology_version_id,
  );
  const evaluations = data.evaluations.filter((e) => e.assessment_id === assessment.id);
  const progress = completion(controls, evaluations);
  // Open on the first control still to score.
  const [selected, setSelected] = useState(
      () => nextUnresolved(controls, evaluations) ?? controls[0]?.id ?? "",
    ),
    [service, setService] = useState(""),
    [search, setSearch] = useState(""),
    [view, setView] = useState<ControlView>("all"),
    [layout, setLayout] = useState<"table" | "form" | "guided">("table");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("bati-controls-layout");
      if (saved === "form" || saved === "guided") setLayout(saved);
    } catch {
      /* storage unavailable: use the table */
    }
  }, []);
  const chooseLayout = (next: "table" | "form" | "guided") => {
    setLayout(next);
    try {
      localStorage.setItem("bati-controls-layout", next);
    } catch {
      /* storage unavailable */
    }
  };
  const evidenced = new Set(
    data.evidenceRecords
      .filter((r: any) => r.assessment_id === assessment.id && r.control_id)
      .map((r: any) => r.control_id as string),
  );
  const filtered = controls.filter(
    (c) =>
      (!service || c.service_id === service) &&
      (!search ||
        `${c.control_id} ${c.requirement}`.toLowerCase().includes(search.toLowerCase())) &&
      inView(
        view,
        c,
        evaluations.find((e) => e.control_id === c.id),
        evidenced,
      ),
  );
  // Moves to a control, clearing the filters if they hide it.
  const goTo = (id: string) => {
    if (!filtered.some((c) => c.id === id)) {
      setService("");
      setSearch("");
      setView("all");
    }
    setSelected(id);
  };
  const control = controls.find((c) => c.id === selected);
  const ownRoles = data.roles.filter((r) => r.user_id === data.userId).map((r) => r.role);
  // Any assigned assessor can score: a Backspace assessor or, for self-assessments,
  // the organisation's own member. The database applies the same rule.
  const editable =
    !demo &&
    assessment.lifecycle_status === "In Progress" &&
    !assessment.paused &&
    (ownRoles.includes("super_admin") ||
      data.assignments.some(
        (a) => a.assessment_id === assessment.id && a.assessor_id === data.userId,
      ));
  const lockReason = readOnlyReason({
    demo: demo || !!assessment.is_demo,
    status: assessment.lifecycle_status,
    paused: !!assessment.paused,
    isSuperAdmin: ownRoles.includes("super_admin"),
    isAssigned: data.assignments.some(
      (a) => a.assessment_id === assessment.id && a.assessor_id === data.userId,
    ),
    canManage:
      ownRoles.includes("super_admin") ||
      ((data as any).myOrganizations ?? []).some(
        (o: { id: string; isAdmin: boolean }) => o.id === assessment.organization_id && o.isAdmin,
      ),
  });
  const canUpdate = ((data as any).myOrganizations ?? []).some(
    (o: { id: string; canUpdate: boolean }) => o.id === assessment.organization_id && o.canUpdate,
  );
  const name = data.profiles.find((p) => p.id === data.userId)?.display_name;
  const organization = data.organizations.find((o) => o.id === assessment.organization_id);
  const directEvidenceLinks = evaluations
    .filter((e: any) => e.evidence_id)
    .map((e: any) => ({
      assessment_id: assessment.id,
      control_id: e.control_id,
      entity_type: "evidence",
      entity_id: e.evidence_id,
    }));
  const directRemediationLinks = data.remediations
    .filter((row: any) => row.organization_id === assessment.organization_id && row.control_id)
    .map((row: any) => ({
      assessment_id: assessment.id,
      control_id: row.control_id,
      entity_type: "remediation",
      entity_id: row.id,
    }));
  const registerLinks = [
    ...data.registerLinks.filter((link: any) => link.assessment_id === assessment.id),
    ...directEvidenceLinks,
    ...directRemediationLinks,
  ];
  const linkageRows = buildControlLinkage({
    controls,
    evaluations,
    links: registerLinks,
    records: {
      evidence: data.evidenceRecords.filter((r: any) => r.assessment_id === assessment.id),
      remediation: data.remediations.filter(
        (r: any) => r.organization_id === assessment.organization_id,
      ),
      ai_system: data.aiSystems.filter(
        (r: any) => r.organization_id === assessment.organization_id,
      ),
      model: data.models.filter((r: any) => r.organization_id === assessment.organization_id),
      incident: data.incidents.filter((r: any) => r.organization_id === assessment.organization_id),
    },
    sectorMultipliers: Object.fromEntries(
      services.map((s) => [s.id, sectorMultiplierFor(assessment.sector, s.code)]),
    ),
  });
  return (
    <AppLayout role={role} section="assessments" demo={demo} {...(name ? { name } : {})}>
      <div className="page-heading">
        <div>
          <Button variant="link" className="p-0 h-auto mb-3" asChild>
            <Link
              to={demo ? "/demo/$role/$section" : "/$role/$section"}
              params={{ role, section: "assessments" }}
            >
              <ArrowLeft />
              Assessments
            </Link>
          </Button>
          <h1>{assessment.reference}</h1>
          <p>
            {organization?.name} · {assessment.period} · {assessment.lifecycle_status}
            {assessment.paused ? " · Paused" : ""}
          </p>
        </div>
        {!demo &&
          (role !== "client" || assessment.lifecycle_status === "Completed" || canUpdate) && (
            <Button variant="outline" size="sm" asChild>
              <Link to="/$role/assessments/$id/results" params={{ role, id: assessment.id }}>
                View results
              </Link>
            </Button>
          )}
        <span className="badge">{editable ? "Assessment input" : "Read only"}</span>
      </div>
      {(demo || assessment.is_demo) && <DemoBanner />}
      {!demo && (
        <NextStepBanner
          data={data}
          assessmentId={assessment.id}
          role={role}
          hideAction="controls"
        />
      )}
      <AssessmentScoringPanel
        key={assessment.id}
        data={data}
        assessment={assessment}
        role={role}
        canEdit={editable}
        collapsible
      />
      <ControlLinkageMonitor rows={linkageRows} />
      <div className="assessment-context">
        <div>
          <small>Scope</small>
          <p>{assessment.scope || "Scope not recorded"}</p>
        </div>
        <div>
          <small>Assessment lead</small>
          <p>
            {data.profiles.find(
              (p) =>
                p.id ===
                data.assignments.find((a) => a.assessment_id === assessment.id && a.is_lead)
                  ?.assessor_id,
            )?.display_name || "Unassigned"}
          </p>
        </div>
        <div>
          <small>Assessment period</small>
          <p>
            {assessment.start_date ?? "Not scheduled"} — {assessment.end_date ?? "Not scheduled"}
          </p>
        </div>
      </div>
      <div className="methodology-summary">
        <div>
          <strong>{progress.percent}%</strong>
          <span>Completion</span>
        </div>
        <div>
          <strong>
            {progress.assessed}/{progress.total}
          </strong>
          <span>Resolved controls</span>
        </div>
        <div>
          <strong>{progress.applicable}</strong>
          <span>Applicable</span>
        </div>
        <div>
          <strong>{progress.excluded}</strong>
          <span>Excluded</span>
        </div>
        <div>
          <strong>{progress.outstanding}</strong>
          <span>Outstanding</span>
        </div>
      </div>
      <div className="mb-6">
        <Progress value={progress.percent} />
      </div>
      <details className="assessment-service-progress" open>
        <summary>Service completion · select a service to show only its controls</summary>
        <div className="service-progress-grid">
          {services.map((s) => {
            const p = completion(
              controls.filter((c) => c.service_id === s.id),
              evaluations,
            );
            return (
              <button
                type="button"
                key={s.id}
                title={s.name}
                aria-pressed={service === s.id}
                className={`rounded-md p-2 text-left hover:bg-secondary ${service === s.id ? "ring-2 ring-primary" : ""}`}
                onClick={() => setService(service === s.id ? "" : s.id)}
              >
                <div className="flex justify-between gap-2 mb-2">
                  <strong>{s.code}</strong>
                  <span>
                    {p.assessed}/{p.total} · {p.percent}%
                  </span>
                </div>
                <Progress value={p.percent} />
              </button>
            );
          })}
        </div>
      </details>
      <div className="assessment-filters">
        <label className="field grow">
          Search controls
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Control ID or requirement"
          />
        </label>
        <label className="field">
          Service
          <select value={service} onChange={(e) => setService(e.target.value)}>
            <option value="">All services</option>
            {services.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Show
          <select value={view} onChange={(e) => setView(e.target.value as ControlView)}>
            {CONTROL_VIEWS.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {lockReason && (
        <div
          role="status"
          className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm"
        >
          <LockKeyhole size={18} className="shrink-0 text-amber-700" aria-hidden />
          <div className="min-w-[240px] flex-1">
            <p className="font-semibold">{lockReason.title}</p>
            <p className="text-muted-foreground">{lockReason.detail}</p>
          </div>
          {lockReason.fix === "edit-assessment" && (
            <Button size="sm" asChild>
              <Link to="/$role/$section" params={{ role, section: "assessments" }}>
                Edit the assessment
              </Link>
            </Button>
          )}
        </div>
      )}
      <div className="mb-3 flex items-center gap-2" role="group" aria-label="Layout">
        <span className="text-sm text-muted-foreground">
          {editable ? "Enter scores in" : "View as"}
        </span>
        <Button
          size="sm"
          variant={layout === "table" ? "default" : "outline"}
          aria-pressed={layout === "table"}
          onClick={() => chooseLayout("table")}
        >
          A table
        </Button>
        <Button
          size="sm"
          variant={layout === "form" ? "default" : "outline"}
          aria-pressed={layout === "form"}
          onClick={() => chooseLayout("form")}
        >
          One control at a time
        </Button>
        <Button
          size="sm"
          variant={layout === "guided" ? "default" : "outline"}
          aria-pressed={layout === "guided"}
          onClick={() => chooseLayout("guided")}
        >
          Guided questions
        </Button>
      </div>
      {layout === "guided" && controls.length ? (
        <ControlQuestionnaire
          data={data}
          assessment={assessment}
          controls={filtered}
          services={services as any}
          editable={editable}
        />
      ) : layout === "table" && controls.length ? (
        <ControlGrid
          data={data}
          assessment={assessment}
          controls={filtered}
          services={services as any}
          editable={editable}
        />
      ) : control ? (
        <ControlSession
          key={control.id}
          data={data}
          assessment={assessment}
          control={control}
          filtered={filtered}
          select={setSelected}
          goTo={goTo}
          nextUnscoredId={nextUnresolved(controls, evaluations, control.id)}
          editable={editable}
        />
      ) : (
        <Empty
          title="No controls available"
          description="This assessment does not yet have an imported methodology version."
        />
      )}
      <details className="assessment-service-progress mt-6">
        <summary>Assessment history</summary>
        {data.history
          .filter((h) => h.assessment_id === assessment.id)
          .map((h) => (
            <div className="summary-row" key={h.id}>
              <span>{h.action}</span>
              <small className="ml-auto">{new Date(h.created_at).toLocaleString()}</small>
            </div>
          ))}
        {!data.history.some((h) => h.assessment_id === assessment.id) && (
          <p className="text-sm text-muted-foreground mt-4">No history recorded.</p>
        )}
      </details>
    </AppLayout>
  );
}

function ControlSession({
  data,
  assessment,
  control,
  filtered,
  select,
  goTo,
  nextUnscoredId,
  editable,
}: {
  data: WorkspaceData;
  assessment: Assessment;
  control: Control;
  filtered: Control[];
  select: (id: string) => void;
  goTo: (id: string) => void;
  nextUnscoredId: string | null;
  editable: boolean;
}) {
  const evaluation = data.evaluations.find(
    (e) => e.assessment_id === assessment.id && e.control_id === control.id,
  );
  const { draft, update, flush, reload, dirty, state, error } = useEvaluationDraft(
    assessment.id,
    control.id,
    evaluation,
    editable,
  );
  const blocker = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: dirty,
    withResolver: true,
  });
  const index = filtered.findIndex((c) => c.id === control.id);
  async function choose(id: string) {
    if (await flush()) select(id);
  }
  async function nextUnscored() {
    if (nextUnscoredId && (await flush())) goTo(nextUnscoredId);
  }
  // Keyboard scoring: 0–4 score, X not applicable, arrows move, U next unscored, Ctrl/⌘+S save.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e: KeyboardEvent) => {
    if (e.defaultPrevented || blocker.status === "blocked") return;
    const target = e.target as HTMLElement | null;
    const action = shortcutFor({
      key: e.key,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      altKey: e.altKey,
      targetTag: target?.tagName ?? "",
      targetEditable: !!target?.isContentEditable,
    });
    if (!action) return;
    if (action.type === "score" || action.type === "not-applicable" || action.type === "save") {
      if (!editable) return;
      e.preventDefault();
      if (action.type === "score") update({ applicability: "Yes", score: action.score });
      else if (action.type === "not-applicable") update({ applicability: "No", score: null });
      else void flush();
      return;
    }
    e.preventDefault();
    if (action.type === "next-unscored") void nextUnscored();
    else {
      const c = filtered[index + (action.type === "next" ? 1 : -1)];
      if (c) void choose(c.id);
    }
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  const service = data.services.find((s) => s.id === control.service_id);
  const linkRecord = useServerFn(linkAssessmentControlRegisterRecord);
  const queryClient = useQueryClient();
  const [selectedEntityType, setSelectedEntityType] = useState<
    "evidence" | "remediation" | "ai_system" | "model" | "incident"
  >("remediation");
  const [selectedRegisterRecord, setSelectedRegisterRecord] = useState("");
  const [linkError, setLinkError] = useState("");
  const [addingEvidence, setAddingEvidence] = useState(false);
  const existingLinks = data.registerLinks.filter(
    (link: any) => link.assessment_id === assessment.id && link.control_id === control.id,
  );
  const existingIds = new Set(
    existingLinks.map((link: any) => link.entity_type + ":" + link.entity_id),
  );
  for (const row of data.evidenceRecords.filter(
    (item: any) => item.assessment_id === assessment.id && item.control_id === control.id,
  ))
    existingIds.add("evidence:" + row.id);
  for (const row of data.remediations.filter(
    (item: any) =>
      item.organization_id === assessment.organization_id && item.control_id === control.id,
  ))
    existingIds.add("remediation:" + row.id);
  const linkableRecords =
    selectedEntityType === "evidence"
      ? data.evidenceRecords.filter(
          (row: any) =>
            row.assessment_id === assessment.id &&
            row.organization_id === assessment.organization_id,
        )
      : selectedEntityType === "remediation"
        ? data.remediations.filter((row: any) => row.organization_id === assessment.organization_id)
        : selectedEntityType === "ai_system"
          ? data.aiSystems.filter((row: any) => row.organization_id === assessment.organization_id)
          : selectedEntityType === "model"
            ? data.models.filter((row: any) => row.organization_id === assessment.organization_id)
            : data.incidents.filter(
                (row: any) => row.organization_id === assessment.organization_id,
              );
  async function addRegisterLink() {
    if (!selectedRegisterRecord) return;
    setLinkError("");
    try {
      await linkRecord({
        data: {
          assessment_id: assessment.id,
          control_id: control.id,
          entity_type: selectedEntityType,
          entity_id: selectedRegisterRecord,
        },
      });
      setSelectedRegisterRecord("");
      await queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
    } catch (error) {
      setLinkError(error instanceof Error ? error.message : "Unable to link register record.");
    }
  }
  return (
    <>
      {blocker.status === "blocked" && (
        <div className="assessment-modal-backdrop">
          <section
            className="assessment-modal compact"
            role="dialog"
            aria-modal="true"
            aria-label="Unsaved control changes"
          >
            <h2 className="text-xl font-semibold mb-4">Unsaved control changes</h2>
            <div className="flex gap-3">
              <Button variant="outline" onClick={() => blocker.reset()}>
                Stay
              </Button>
              <Button
                onClick={async () => {
                  if (await flush()) blocker.proceed();
                }}
              >
                Save and continue
              </Button>
            </div>
            {error && (
              <p className="form-error mt-4" role="alert">
                {error}
              </p>
            )}
          </section>
        </div>
      )}
      <div className="assessment-console">
        <section className="control-selector" aria-label="Assessment controls">
          <div className="control-selector-heading">{filtered.length} controls</div>
          <div className="control-selector-list">
            {filtered.map((c) => {
              const e = data.evaluations.find(
                (e) => e.assessment_id === assessment.id && e.control_id === c.id,
              );
              return (
                <Button
                  key={c.id}
                  variant="ghost"
                  className={`control-choice ${c.id === control.id ? "selected" : ""}`}
                  onClick={() => void choose(c.id)}
                >
                  <span className="control-choice-title">
                    <strong>{c.control_id}</strong>
                    {isResolved(e) ? (
                      <CheckCircle2 className="text-success" />
                    ) : (
                      <Clock className="text-muted-foreground" />
                    )}
                  </span>
                  <span>{c.requirement}</span>
                </Button>
              );
            })}
            {!filtered.length && (
              <p className="p-5 text-sm text-muted-foreground">No matching controls.</p>
            )}
          </div>
        </section>
        <Panel
          title={control.control_id}
          subtitle={`${service?.code ?? ""} · ${control.trust_dimension}`}
          action={
            <span className={`badge ${control.critical ? "review" : "pending"}`}>
              {control.critical && <ShieldAlert size={12} />} {control.risk_class} ·{" "}
              {control.risk_weight}
            </span>
          }
        >
          <div className="panel-body">
            <h2 className="control-requirement">{control.requirement}</h2>
            <div className="control-evidence">
              <small>Minimum evidence</small>
              <p>{control.minimum_evidence}</p>
              <div className="flex flex-wrap gap-5 mt-3">
                <span>{control.control_area}</span>
                <span>{control.frequency}</span>
              </div>
            </div>
            {!editable && (
              <div className="control-readonly">
                <LockKeyhole size={14} />
                <span>
                  Read only
                  {assessment.paused
                    ? " · Assessment paused"
                    : assessment.lifecycle_status !== "In Progress"
                      ? ` · ${assessment.lifecycle_status}`
                      : ""}
                </span>
              </div>
            )}
            <form
              className="form-grid"
              onSubmit={(e) => {
                e.preventDefault();
                void flush();
              }}
            >
              <fieldset disabled={!editable} className="form-grid">
                {draft.needs_confirmation && (
                  <div className="flex flex-wrap items-center gap-2 rounded-md bg-amber-100 p-2 text-sm text-amber-900">
                    Copied from the previous assessment. Check it, change anything that is
                    different, or confirm it as it is.
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => update({ needs_confirmation: false })}
                    >
                      Confirm as it is
                    </Button>
                  </div>
                )}
                <label className="field">
                  Risk class for this assessment
                  <select
                    value={draft.risk_class}
                    onChange={(e) =>
                      update({ risk_class: e.target.value as typeof draft.risk_class })
                    }
                  >
                    <option value="">{control.risk_class} (methodology default)</option>
                    {RISK_CLASSES.filter((r) => r !== control.risk_class).map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="form-two-columns">
                  <label className="field">
                    Applicability
                    <select
                      value={draft.applicability}
                      onChange={(e) => {
                        const v = evaluationSchema.shape.applicability.safeParse(e.target.value);
                        if (v.success)
                          update({
                            applicability: v.data,
                            ...(v.data !== "Yes" ? { score: null } : {}),
                          });
                      }}
                    >
                      {["Yes", "No", "Not Yet Determined"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Control score
                    <select
                      disabled={draft.applicability !== "Yes"}
                      value={draft.score ?? ""}
                      onChange={(e) =>
                        update({ score: e.target.value === "" ? null : Number(e.target.value) })
                      }
                    >
                      <option value="">Not scored</option>
                      {CONTROL_SCALE.map((v) => (
                        <option key={v.score} value={v.score}>
                          {v.score} · {v.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="form-two-columns">
                  <label className="field">
                    Finding severity
                    <select
                      value={draft.finding_severity}
                      onChange={(e) => {
                        const v = evaluationSchema.shape.finding_severity.safeParse(e.target.value);
                        if (v.success) update({ finding_severity: v.data });
                      }}
                    >
                      {["None", "Low", "Medium", "High", "Critical"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Test result
                    <select
                      value={draft.test_result}
                      onChange={(e) => {
                        const v = evaluationSchema.shape.test_result.safeParse(e.target.value);
                        if (v.success) update({ test_result: v.data });
                      }}
                    >
                      {["Pass", "Partial", "Fail", "Not Tested", "N/A"].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    Control owner
                    <input
                      maxLength={200}
                      value={draft.control_owner}
                      onChange={(e) => update({ control_owner: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    Due date
                    <input
                      type="date"
                      value={draft.due_date}
                      onChange={(e) => update({ due_date: e.target.value })}
                    />
                  </label>
                </div>
                {addingEvidence && (
                  <QuickEvidenceDialog
                    assessment={assessment}
                    control={control}
                    existingReferences={data.evidenceRecords
                      .filter((r: any) => r.organization_id === assessment.organization_id)
                      .map((r: any) => r.reference)}
                    close={() => setAddingEvidence(false)}
                    created={(id) => update({ evidence_id: id })}
                  />
                )}
                <div className="flex items-end justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!editable}
                    onClick={() => setAddingEvidence(true)}
                  >
                    Add new evidence for this control
                  </Button>
                </div>
                <label className="field">
                  Linked evidence record
                  <select
                    value={draft.evidence_id}
                    onChange={(e) => update({ evidence_id: e.target.value })}
                  >
                    <option value="">No evidence linked</option>
                    {data.evidenceRecords
                      .filter(
                        (record: any) =>
                          record.assessment_id === assessment.id &&
                          record.organization_id === assessment.organization_id,
                      )
                      .map((record: any) => (
                        <option key={record.id} value={record.id}>
                          {record.reference} · {record.title}
                          {record.evidence_score === null
                            ? " · Not scored"
                            : ` · Evidence ${record.evidence_score}/4`}
                        </option>
                      ))}
                  </select>
                </label>
                <div className="rounded-md border p-3">
                  <p className="mb-2 text-sm font-medium">Link a register record to this control</p>
                  <div className="grid gap-2 md:grid-cols-2">
                    <label className="field">
                      Register type
                      <select
                        value={selectedEntityType}
                        onChange={(e) => {
                          setSelectedEntityType(e.target.value as typeof selectedEntityType);
                          setSelectedRegisterRecord("");
                        }}
                      >
                        <option value="remediation">Remediation action</option>
                        <option value="evidence">Evidence</option>
                        <option value="ai_system">AI system</option>
                        <option value="model">Model</option>
                        <option value="incident">Incident</option>
                      </select>
                    </label>
                    <label className="field">
                      Register record
                      <select
                        value={selectedRegisterRecord}
                        onChange={(e) => setSelectedRegisterRecord(e.target.value)}
                      >
                        <option value="">Select an unlinked record…</option>
                        {linkableRecords
                          .filter((row: any) => !existingIds.has(selectedEntityType + ":" + row.id))
                          .map((row: any) => (
                            <option key={row.id} value={row.id}>
                              {row.reference} · {row.title} · {row.status}
                            </option>
                          ))}
                      </select>
                    </label>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!editable || !selectedRegisterRecord}
                      onClick={() => void addRegisterLink()}
                    >
                      Link record
                    </Button>
                    <span className="text-xs text-muted-foreground">
                      Includes remediation action-to-control links
                    </span>
                  </div>
                  {linkError && (
                    <p role="alert" className="mt-2 text-xs text-destructive">
                      {linkError}
                    </p>
                  )}
                </div>
                <label className="field">
                  Assessor notes
                  <textarea
                    rows={4}
                    maxLength={10000}
                    value={draft.assessor_notes}
                    onChange={(e) => update({ assessor_notes: e.target.value })}
                  />
                </label>
              </fieldset>
              {error && (
                <div role="alert" className="form-error">
                  {error}
                  <div className="flex gap-2 mt-2">
                    <Button variant="outline" size="sm" type="button" onClick={() => void flush()}>
                      <Save />
                      Retry save
                    </Button>
                    <Button variant="outline" size="sm" type="button" onClick={() => void reload()}>
                      <RefreshCw />
                      Reload saved control
                    </Button>
                  </div>
                </div>
              )}
              <div className="control-editor-footer">
                <span
                  role="status"
                  className={state === "error" ? "text-destructive" : "text-muted-foreground"}
                >
                  {editable
                    ? state === "saved"
                      ? "All changes saved"
                      : state === "saving"
                        ? "Saving…"
                        : state === "error"
                          ? "Changes not saved"
                          : "Unsaved changes"
                    : `Revision ${draft.expected_revision}`}
                </span>
                <div className="flex gap-2">
                  {nextUnscoredId && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      title="Next unscored control (U)"
                      onClick={() => void nextUnscored()}
                    >
                      Next unscored
                      <SkipForward />
                    </Button>
                  )}
                  {editable && (
                    <Button
                      type="submit"
                      variant="outline"
                      size="sm"
                      disabled={!dirty || state === "saving"}
                    >
                      <Save />
                      Save
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Previous control"
                    disabled={index <= 0}
                    onClick={() => {
                      const c = filtered[index - 1];
                      if (c) void choose(c.id);
                    }}
                  >
                    <ChevronLeft />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Next control"
                    disabled={index < 0 || index >= filtered.length - 1}
                    onClick={() => {
                      const c = filtered[index + 1];
                      if (c) void choose(c.id);
                    }}
                  >
                    <ChevronRight />
                  </Button>
                </div>
              </div>
            </form>
            {editable && (
              <p className="mt-3 text-xs text-muted-foreground">
                Keyboard: <kbd>0</kbd>–<kbd>4</kbd> score · <kbd>X</kbd> not applicable ·{" "}
                <kbd>←</kbd> <kbd>→</kbd> previous / next · <kbd>U</kbd> next unscored ·{" "}
                <kbd>Ctrl</kbd>+<kbd>S</kbd> save. Changes save automatically.
              </p>
            )}
          </div>
        </Panel>
      </div>
    </>
  );
}
function ControlLinkageMonitor({ rows }: { rows: any[] }) {
  const missingCount = rows.filter((row: any) => row.missing.length).length;
  return (
    // Collapsed by default so score entry is close to the top; expand to review links.
    <details
      className="linkage-monitor mb-6 rounded-lg border bg-card"
      aria-label="Control linkage monitor"
    >
      <summary className="cursor-pointer p-5">
        <h2 className="inline text-lg font-semibold">Control linkage monitor</h2>
        <span className="ml-2 text-sm text-muted-foreground">
          {missingCount
            ? `${missingCount} of ${rows.length} controls have missing links`
            : `All ${rows.length} controls are linked`}{" "}
          · click to expand
        </span>
      </summary>
      <p className="px-5 pb-4 text-sm text-muted-foreground">
        Register links reconciled per control. Missing relationships are shown explicitly; priority
        follows the BATI workbook index.
      </p>
      <div className="overflow-x-auto px-5 pb-5">
        <table className="w-full min-w-[900px] text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="p-2">Control</th>
              <th className="p-2">Evidence</th>
              <th className="p-2">Remediation</th>
              <th className="p-2">AI systems</th>
              <th className="p-2">Models</th>
              <th className="p-2">Incidents</th>
              <th className="p-2">Missing links</th>
              <th className="p-2 text-right">Priority</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row: any) => (
              <tr className="border-b align-top" key={row.control_id}>
                <td className="p-2">
                  <strong>{row.control_id}</strong>
                  <p className="mt-1 max-w-56 text-xs text-muted-foreground">{row.control_name}</p>
                </td>
                <td className="p-2">{linkLabels(row.evidence)}</td>
                <td className="p-2">{linkLabels(row.remediations)}</td>
                <td className="p-2">{linkLabels(row.ai_systems)}</td>
                <td className="p-2">{linkLabels(row.models)}</td>
                <td className="p-2">{linkLabels(row.incidents)}</td>
                <td className="p-2">
                  {row.missing.length ? (
                    <div className="flex max-w-40 flex-wrap gap-1">
                      {row.missing.map((item: string) => (
                        <span key={item} className="rounded bg-muted px-2 py-1 text-xs">
                          {item}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">No missing links</span>
                  )}
                </td>
                <td className="p-2 text-right font-semibold tabular-nums">
                  {row.priority_index.toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
function linkLabels(items: any[]) {
  return items.length ? (
    <ul className="space-y-1">
      {items.map((item: any) => (
        <li
          key={item.id}
          className="max-w-40 truncate"
          title={item.title ?? item.reference ?? item.id}
        >
          {item.reference ?? item.title ?? item.id}
        </li>
      ))}
    </ul>
  ) : (
    <span className="text-xs text-muted-foreground">None linked</span>
  );
}
