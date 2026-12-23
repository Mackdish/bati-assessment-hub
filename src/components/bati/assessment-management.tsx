import type { Sector } from "@/features/bati/scoring-config";
import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import type { DashboardRole } from "@/features/bati/model";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, ArrowUpRight, Pencil, History, Save, X, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, Progress, Empty } from "./primitives";
import {
  deleteAssessment,
  manageAssessment,
  requestAssessment,
} from "@/features/assessments/data.functions";
import { useReportPermissions } from "./formal-reports";
import { assessmentWorkspaceQuery, type WorkspaceData } from "@/features/assessments/queries";
import {
  assessmentSchema,
  completion,
  statuses,
  type Assessment,
  type AssessmentInput,
} from "@/features/assessments/model";
import { SECTORS } from "@/features/bati/scoring-config";
export function AssessmentManagement({
  data,
  role,
  demo,
}: {
  data: WorkspaceData;
  role: DashboardRole;
  demo: boolean;
}) {
  const [editing, setEditing] = useState<Assessment | null | undefined>(),
    [history, setHistory] = useState(""),
    [deleting, setDeleting] = useState<Assessment | null>(null),
    [deletedMessage, setDeletedMessage] = useState(""),
    [requesting, setRequesting] = useState(false),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState("");
  const rows = data.assessments.filter(
    (a) =>
      (!search ||
        `${a.reference} ${data.organizations.find((o) => o.id === a.organization_id)?.name}`
          .toLowerCase()
          .includes(search.toLowerCase())) &&
      (!status || a.lifecycle_status === status),
  );
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>
            {role === "admin"
              ? "Assessment management"
              : role === "client"
                ? "Organisation assessments"
                : "My assigned assessments"}
          </h1>
          <p>{demo ? "Demonstration records" : "Your authorised assessments"} · BATI v1.2</p>
        </div>
        {role === "client" && !demo && data.organizations.length > 0 && (
          <Button
            onClick={() => {
              setDeletedMessage("");
              setRequesting(true);
            }}
          >
            <Plus />
            Request an assessment
          </Button>
        )}
        {role === "admin" &&
          (demo ? (
            <Button asChild>
              <Link to="/auth">
                <Plus />
                Sign in to create
              </Link>
            </Button>
          ) : (
            <Button onClick={() => setEditing(null)}>
              <Plus />
              New assessment
            </Button>
          ))}
      </div>
      <div className="assessment-filters">
        <label className="field grow">
          Search assessments
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Reference or organisation"
          />
        </label>
        <label className="field">
          Status
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>
            {statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
      </div>
      <Panel title={`${rows.length} assessments`}>
        <div className="table-scroll mt-5">
          <table className="data-table">
            <thead>
              <tr>
                <th>Assessment / organisation</th>
                <th>Period / deadline</th>
                <th>Status</th>
                <th>Lead</th>
                <th>Completion</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const controls = data.controls.filter(
                  (c) => c.methodology_version_id === a.methodology_version_id,
                );
                const p = completion(
                  controls,
                  data.evaluations.filter((e) => e.assessment_id === a.id),
                );
                const lead = data.assignments.find((s) => s.assessment_id === a.id && s.is_lead);
                return (
                  <tr key={a.id}>
                    <td>
                      <strong>{a.reference}</strong>
                      <small className="block text-muted-foreground mt-1">
                        {data.organizations.find((o) => o.id === a.organization_id)?.name}
                      </small>
                      <small className="block text-muted-foreground">{a.sector}</small>
                    </td>
                    <td>
                      {a.period}
                      <small className="block text-muted-foreground mt-1">
                        {a.end_date ?? "Not scheduled"}
                      </small>
                    </td>
                    <td>
                      <span className="badge">{a.lifecycle_status}</span>
                      {a.paused && <small className="block text-warning mt-1">Paused</small>}
                    </td>
                    <td>
                      {data.profiles.find((p) => p.id === lead?.assessor_id)?.display_name ||
                        "Unassigned"}
                    </td>
                    <td>
                      <div className="w-32">
                        <Progress value={p.percent} />
                        <small className="block mt-2">
                          {p.assessed}/{p.total} resolved · {p.percent}%
                        </small>
                        <small className="text-muted-foreground">
                          {p.applicable} applicable · {p.outstanding} outstanding
                        </small>
                      </div>
                    </td>
                    <td>
                      <div className="flex gap-1">
                        {
                          <Button variant="outline" size="sm" asChild>
                            <Link
                              to={
                                demo
                                  ? "/demo/$role/assessments/$id/controls"
                                  : "/$role/assessments/$id/controls"
                              }
                              params={{ role, id: a.id }}
                            >
                              Open
                              <ArrowUpRight />
                            </Link>
                          </Button>
                        }
                        {!demo && (role !== "client" || a.lifecycle_status === "Completed") && (
                          <Button variant="outline" size="sm" asChild>
                            <Link to="/$role/assessments/$id/results" params={{ role, id: a.id }}>
                              Results
                            </Link>
                          </Button>
                        )}
                        {role === "admin" && !demo && a.lifecycle_status !== "Closed" && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Edit ${a.reference}`}
                            onClick={() => setEditing(a)}
                          >
                            <Pencil />
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`History ${a.reference}`}
                          onClick={() => setHistory(history === a.id ? "" : a.id)}
                        >
                          <History />
                        </Button>
                        {role === "admin" && !demo && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label={`Delete ${a.reference}`}
                            title="Delete assessment"
                            onClick={() => {
                              setDeletedMessage("");
                              setDeleting(a);
                            }}
                          >
                            <Trash2 />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!rows.length && (
          <Empty
            title="No assessments found"
            description="Create an assessment or ask your administrator to assign one."
          />
        )}
      </Panel>
      {deletedMessage && (
        <p role="status" className="rounded-md border border-emerald-300 bg-emerald-50 p-3 text-sm">
          {deletedMessage}
        </p>
      )}
      {requesting && (
        <RequestAssessmentPanel
          organizations={data.organizations}
          onClose={() => setRequesting(false)}
          onRequested={(message) => {
            setRequesting(false);
            setDeletedMessage(message);
          }}
        />
      )}
      {deleting && (
        <DeleteAssessmentPanel
          assessment={deleting}
          organizationName={
            data.organizations.find((o) => o.id === deleting.organization_id)?.name ?? ""
          }
          onClose={() => setDeleting(null)}
          onDeleted={(message) => {
            setDeleting(null);
            setHistory("");
            setDeletedMessage(message);
          }}
        />
      )}
      {history && (
        <Panel title="Assessment history">
          <div className="panel-body">
            {data.history
              .filter((h) => h.assessment_id === history)
              .map((h) => (
                <div className="summary-row" key={h.id}>
                  <span>{h.action}</span>
                  <small className="ml-auto">{new Date(h.created_at).toLocaleString()}</small>
                </div>
              ))}
            {!data.history.some((h) => h.assessment_id === history) && (
              <p className="text-sm text-muted-foreground">No history has been recorded.</p>
            )}
          </div>
        </Panel>
      )}
      {editing !== undefined && (
        <AssessmentForm assessment={editing} data={data} close={() => setEditing(undefined)} />
      )}
    </>
  );
}
function AssessmentForm({
  assessment,
  data,
  close,
}: {
  assessment: Assessment | null;
  data: WorkspaceData;
  close: () => void;
}) {
  const assignments = data.assignments.filter((a) => a.assessment_id === assessment?.id);
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState<AssessmentInput>({
    ...(assessment ? { id: assessment.id } : {}),
    organization_id: assessment?.organization_id ?? data.organizations[0]?.id ?? "",
    period: assessment?.period ?? "2026",
    reference_date: assessment?.reference_date ?? today,
    sector: (assessment?.sector || data.organizations[0]?.sector || "") as Sector,
    start_date: assessment?.start_date ?? today,
    end_date: assessment?.end_date ?? today,
    scope: assessment?.scope ?? "",
    priority:
      assessment?.priority === "High"
        ? "High"
        : assessment?.priority === "Critical"
          ? "Critical"
          : assessment?.priority === "Low"
            ? "Low"
            : "Normal",
    lifecycle_status: statuses.find((s) => s === assessment?.lifecycle_status) ?? "Draft",
    lead_id: assignments.find((a) => a.is_lead)?.assessor_id ?? "",
    additional_assessors: assignments.filter((a) => !a.is_lead).map((a) => a.assessor_id),
    paused: assessment?.paused ?? false,
    duplicate_authorized: assessment?.duplicate_authorized ?? false,
    duplicate_reason: assessment?.duplicate_reason ?? "",
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const save = useServerFn(manageAssessment),
    queryClient = useQueryClient();
  const assessors = data.profiles.filter((p) =>
    data.roles.some((r) => r.user_id === p.id && r.role === "assessor"),
  );
  const update = (values: Partial<AssessmentInput>) => setForm((f) => ({ ...f, ...values }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const valid = assessmentSchema.safeParse(form);
    if (!valid.success) {
      setError(valid.error.issues[0]?.message ?? "Check the form");
      return;
    }
    setBusy(true);
    try {
      await save({ data: valid.data });
      await queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="assessment-modal-backdrop">
      <section
        className="assessment-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Assessment details"
      >
        <div className="flex justify-between items-center mb-5">
          <h2 className="text-xl font-semibold">
            {assessment ? "Edit assessment" : "New assessment"}
          </h2>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close assessment form"
            onClick={close}
            disabled={busy}
          >
            <X />
          </Button>
        </div>
        <form className="form-grid" onSubmit={submit}>
          <div className="form-two-columns">
            <label className="field">
              Organisation
              <select
                required
                value={form.organization_id}
                onChange={(e) =>
                  update({
                    organization_id: e.target.value,
                    sector: (data.organizations.find((o) => o.id === e.target.value)?.sector ??
                      "") as Sector,
                  })
                }
              >
                {data.organizations.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Sector
              <select
                required
                value={form.sector}
                onChange={(e) => update({ sector: e.target.value as Sector })}
              >
                <option value="">Choose a sector</option>
                {SECTORS.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Assessment period
              <input
                required
                value={form.period}
                onChange={(e) => update({ period: e.target.value })}
              />
            </label>
            <label className="field">
              Scoring reference date
              <input
                type="date"
                required
                value={form.reference_date}
                onChange={(e) => update({ reference_date: e.target.value })}
              />
            </label>
            <label className="field">
              Priority
              <select
                value={form.priority}
                onChange={(e) => {
                  const priority = assessmentSchema.shape.priority.safeParse(e.target.value);
                  if (priority.success) update({ priority: priority.data });
                }}
              >
                {["Low", "Normal", "High", "Critical"].map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Start date
              <input
                type="date"
                required
                value={form.start_date}
                onChange={(e) => update({ start_date: e.target.value })}
              />
            </label>
            <label className="field">
              End date
              <input
                type="date"
                required
                min={form.start_date}
                value={form.end_date}
                onChange={(e) => update({ end_date: e.target.value })}
              />
            </label>
          </div>
          <label className="field">
            Assessment scope
            <textarea
              required
              rows={3}
              value={form.scope}
              onChange={(e) => update({ scope: e.target.value })}
            />
          </label>
          <div className="form-two-columns">
            <label className="field">
              Assessment lead
              <select
                value={form.lead_id}
                onChange={(e) =>
                  update({
                    lead_id: e.target.value,
                    additional_assessors: form.additional_assessors.filter(
                      (id) => id !== e.target.value,
                    ),
                  })
                }
              >
                <option value="">Unassigned</option>
                {assessors.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.display_name || p.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Status
              <select
                value={form.lifecycle_status}
                onChange={(e) => {
                  const result = assessmentSchema.shape.lifecycle_status.safeParse(e.target.value);
                  if (result.success) update({ lifecycle_status: result.data });
                }}
              >
                {statuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </div>
          <fieldset>
            <legend className="text-xs mb-2">Additional assessors</legend>
            <div className="flex flex-wrap gap-4">
              {assessors
                .filter((p) => p.id !== form.lead_id)
                .map((p) => (
                  <label key={p.id} className="check-field">
                    <input
                      type="checkbox"
                      checked={form.additional_assessors.includes(p.id)}
                      onChange={(e) =>
                        update({
                          additional_assessors: e.target.checked
                            ? [...form.additional_assessors, p.id]
                            : form.additional_assessors.filter((id) => id !== p.id),
                        })
                      }
                    />
                    {p.display_name || p.id.slice(0, 8)}
                  </label>
                ))}
              {!assessors.length && (
                <p className="text-xs text-muted-foreground">No assessor accounts are available.</p>
              )}
            </div>
          </fieldset>
          <label className="check-field">
            <input
              type="checkbox"
              checked={form.paused}
              onChange={(e) => update({ paused: e.target.checked })}
            />
            Pause assessment input
          </label>
          <label className="check-field">
            <input
              type="checkbox"
              checked={form.duplicate_authorized}
              onChange={(e) => update({ duplicate_authorized: e.target.checked })}
            />
            Authorise a duplicate active assessment for this period
          </label>
          {form.duplicate_authorized && (
            <label className="field">
              Authorisation reason
              <input
                required
                value={form.duplicate_reason}
                onChange={(e) => update({ duplicate_reason: e.target.value })}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={close} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              <Save />
              {busy ? "Saving…" : "Save assessment"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}

function DeleteAssessmentPanel({
  assessment,
  organizationName,
  onClose,
  onDeleted,
}: {
  assessment: Assessment;
  organizationName: string;
  onClose: () => void;
  onDeleted: (message: string) => void;
}) {
  const remove = useServerFn(deleteAssessment);
  const queryClient = useQueryClient();
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const matches = confirmation.trim().toUpperCase() === assessment.reference.toUpperCase();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!matches) return;
    setBusy(true);
    setError("");
    try {
      const result = await remove({
        data: { assessment_id: assessment.id, confirmation: confirmation.trim() },
      });
      await queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
      onDeleted(
        `Deleted ${result.reference}: ${result.evaluations} evaluations, ${result.evidence_records} evidence records and ${result.score_runs} score runs removed.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "The assessment could not be deleted.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={`Delete ${assessment.reference}`}>
      <form className="panel-body space-y-3" onSubmit={submit}>
        <p className="text-sm">
          This permanently deletes the assessment
          {organizationName ? ` for ${organizationName}` : ""} ({assessment.period}), together with
          its control evaluations, the evidence records attached to it, its score history,
          sign-offs, operational inputs and history. This cannot be undone.
        </p>
        <p className="text-sm text-muted-foreground">
          The organisation, its members and its registers are kept. If formal reports were issued
          for this assessment, revoke them under Reports &amp; Certification first.
        </p>
        <label className="block text-sm font-medium" htmlFor="delete-confirmation">
          Type <span className="font-mono">{assessment.reference}</span> to confirm
        </label>
        <input
          id="delete-confirmation"
          className="w-full rounded-md border px-3 py-2 font-mono text-sm"
          value={confirmation}
          onChange={(e) => setConfirmation(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="destructive" disabled={!matches || busy}>
            <Trash2 />
            {busy ? "Deleting…" : "Delete assessment"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function RequestAssessmentPanel({
  organizations,
  onClose,
  onRequested,
}: {
  organizations: { id: string; name: string; sector?: string | null }[];
  onClose: () => void;
  onRequested: (message: string) => void;
}) {
  const request = useServerFn(requestAssessment);
  const queryClient = useQueryClient();
  const year = new Date().getFullYear();
  const [form, setForm] = useState({
    organization_id: organizations[0]?.id ?? "",
    period: String(year),
    scope: "",
    sector: ((organizations[0]?.sector as Sector) || "") as Sector | "",
    reference_date: `${year}-12-31`,
    start_date: new Date().toISOString().slice(0, 10),
    end_date: `${year}-12-31`,
    priority: "Normal" as "Low" | "Normal" | "High" | "Critical",
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { canRevoke: isOrgAdmin } = useReportPermissions(form.organization_id || undefined);
  const update = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!form.sector) {
      setError("Choose a sector.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await request({ data: { ...form, sector: form.sector } });
      await queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
      const org =
        organizations.find((o) => o.id === form.organization_id)?.name ?? "your organisation";
      onRequested(
        `Assessment requested for ${org} (${form.period}). It appears below as a Draft; Backspace AI Trust will assign an assessor and schedule it. You will be notified when the results are available.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "The assessment could not be requested.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Request an assessment">
      <form className="panel-body form-grid md:grid-cols-2" onSubmit={submit}>
        <p className="col-span-full text-sm text-muted-foreground">
          Your request is created as a Draft. A Backspace AI Trust administrator then assigns an
          independent assessor and schedules it. Only organisation administrators can request
          assessments.
        </p>
        <label className="field">
          Organisation
          <select
            value={form.organization_id}
            onChange={(e) =>
              update({
                organization_id: e.target.value,
                sector: ((organizations.find((o) => o.id === e.target.value)?.sector as Sector) ||
                  "") as Sector | "",
              })
            }
          >
            {organizations.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
        {form.organization_id && !isOrgAdmin && (
          <p className="form-error col-span-full">
            You are not an administrator of this organisation, so you cannot request an assessment
            for it. Ask your organisation administrator.
          </p>
        )}
        <label className="field">
          Period
          <input
            required
            maxLength={80}
            value={form.period}
            onChange={(e) => update({ period: e.target.value })}
            placeholder="e.g. 2027 or 2027 H1"
          />
        </label>
        <label className="field">
          Sector
          <select
            required
            value={form.sector}
            onChange={(e) => update({ sector: e.target.value as Sector })}
          >
            <option value="">Choose a sector</option>
            {SECTORS.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Priority
          <select
            value={form.priority}
            onChange={(e) => update({ priority: e.target.value as typeof form.priority })}
          >
            {["Low", "Normal", "High", "Critical"].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Preferred start
          <input
            type="date"
            required
            value={form.start_date}
            onChange={(e) => update({ start_date: e.target.value })}
          />
        </label>
        <label className="field">
          Preferred end
          <input
            type="date"
            required
            value={form.end_date}
            onChange={(e) => update({ end_date: e.target.value })}
          />
        </label>
        <label className="field">
          Reference date (the date the result describes)
          <input
            type="date"
            required
            value={form.reference_date}
            onChange={(e) => update({ reference_date: e.target.value })}
          />
        </label>
        <label className="field col-span-full">
          Scope
          <textarea
            required
            rows={3}
            maxLength={10000}
            value={form.scope}
            onChange={(e) => update({ scope: e.target.value })}
            placeholder="Which AI systems, business units and services should be assessed?"
          />
        </label>
        {error && (
          <p role="alert" className="form-error col-span-full">
            {error}
          </p>
        )}
        <div className="col-span-full flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !isOrgAdmin}>
            {busy ? "Sending…" : "Request assessment"}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
