import type { Sector } from "@/features/bati/scoring-config";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import type { DashboardRole } from "@/features/bati/model";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  ArrowUpRight,
  Pencil,
  History,
  Save,
  X,
  Trash2,
  FileSpreadsheet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, Progress, Empty } from "./primitives";
import { usePriorResults } from "./prior-results";
import {
  deleteAssessment,
  importEvaluations,
  manageAssessment,
} from "@/features/assessments/data.functions";
import {
  ASSESSMENT_TYPES,
  TEAM_ROLES,
  normaliseScope,
  normaliseTeam,
  suggestPrior,
  type ScopeItem,
} from "@/features/assessments/governance";
import {
  planImport,
  readImportTable,
  templateRows,
  type ImportControl,
  type ImportPlan,
} from "@/features/assessments/import";
import {
  IMPORT_FILE_ACCEPT,
  downloadImportTemplate,
  readImportFile,
} from "@/features/assessments/import-file";
import { assessmentWorkspaceQuery, type WorkspaceData } from "@/features/assessments/queries";
import { getOrganisationAdminData } from "@/features/bati/access.functions";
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
    [search, setSearch] = useState(""),
    [status, setStatus] = useState("");
  const isSuperAdmin = data.roles.some(
    (r) => r.user_id === data.userId && r.role === "super_admin",
  );
  const adminOrgIds = new Set(
    ((data as any).myOrganizations ?? [])
      .filter((o: { isAdmin: boolean }) => o.isAdmin)
      .map((o: { id: string }) => o.id),
  );
  const canManage = (a: Assessment) =>
    isSuperAdmin || (adminOrgIds.has(a.organization_id) && a.assurance_type !== "independent");
  const canUpdateIn = (orgId: string) =>
    ((data as any).myOrganizations ?? []).some(
      (o: { id: string; canUpdate: boolean }) => o.id === orgId && o.canUpdate,
    );
  const canCreate = !demo && (isSuperAdmin || adminOrgIds.size > 0);
  const formOrganizations = isSuperAdmin
    ? data.organizations
    : data.organizations.filter((o) => adminOrgIds.has(o.id));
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
        {demo && role === "admin" ? (
          <Button asChild>
            <Link to="/auth">
              <Plus />
              Sign in to create
            </Link>
          </Button>
        ) : canCreate ? (
          <Button onClick={() => setEditing(null)}>
            <Plus />
            New assessment
          </Button>
        ) : null}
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
                      <small className="block text-muted-foreground mt-1">
                        {(a as Assessment).assurance_type === "independent"
                          ? "Independent"
                          : (a as Assessment).independent_requested
                            ? "Self · independent requested"
                            : "Self-assessment"}
                      </small>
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
                        {!demo &&
                          (role !== "client" ||
                            a.lifecycle_status === "Completed" ||
                            canUpdateIn(a.organization_id)) && (
                            <Button variant="outline" size="sm" asChild>
                              <Link to="/$role/assessments/$id/results" params={{ role, id: a.id }}>
                                Results
                              </Link>
                            </Button>
                          )}
                        {!demo && canManage(a) && a.lifecycle_status !== "Closed" && (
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
                        {!demo && canManage(a) && (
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
        <AssessmentForm
          assessment={editing}
          data={data}
          organizations={formOrganizations}
          isSuperAdmin={isSuperAdmin}
          close={() => setEditing(undefined)}
          onMessage={setDeletedMessage}
        />
      )}
    </>
  );
}
function AssessmentForm({
  assessment,
  data,
  organizations,
  isSuperAdmin,
  close,
  onMessage,
}: {
  assessment: Assessment | null;
  data: WorkspaceData;
  organizations: WorkspaceData["organizations"];
  isSuperAdmin: boolean;
  close: () => void;
  onMessage?: (message: string) => void;
}) {
  const assignments = data.assignments.filter((a) => a.assessment_id === assessment?.id);
  const today = new Date().toISOString().slice(0, 10);
  const [form, setForm] = useState<AssessmentInput>({
    ...(assessment ? { id: assessment.id } : {}),
    organization_id: assessment?.organization_id ?? organizations[0]?.id ?? "",
    period: assessment?.period ?? "2026",
    reference_date: assessment?.reference_date ?? today,
    sector: (assessment?.sector || organizations[0]?.sector || "") as Sector,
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
    independent_requested: assessment?.independent_requested ?? false,
    assessment_type: ((ASSESSMENT_TYPES as readonly string[]).includes(
      String(assessment?.assessment_type),
    )
      ? assessment?.assessment_type
      : "Initial") as AssessmentInput["assessment_type"],
    prior_assessment_reference: assessment?.prior_assessment_reference ?? "",
    prior_bati_score:
      assessment?.prior_bati_score != null && assessment.prior_bati_score !== ""
        ? Number(assessment.prior_bati_score)
        : null,
    assessment_team: normaliseTeam(assessment?.assessment_team) as Record<string, string>,
    scope_checklist: normaliseScope(assessment?.scope_checklist),
  });
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const save = useServerFn(manageAssessment),
    queryClient = useQueryClient();
  // Members of the chosen organisation whose role allows assessment updates; super
  // administrators can also assign independent Backspace AI Trust assessors.
  const loadTeam = useServerFn(getOrganisationAdminData);
  const team = useQuery({
    queryKey: ["bati-assessment-team", form.organization_id],
    queryFn: () => loadTeam({ data: { organizationId: form.organization_id } }),
    enabled: !!form.organization_id,
    staleTime: 60_000,
  });
  const assessors = useMemo(() => {
    const roles = new Map((team.data?.roles ?? []).map((r) => [r.id, r]));
    const platformIds = new Set(
      data.roles.filter((r) => r.role === "assessor").map((r) => r.user_id),
    );
    const members = (team.data?.members ?? [])
      .filter((m) => {
        const role = roles.get(m.role_id);
        if (!role || !role.is_active) return false;
        // Backspace assessors added for an earlier assignment are listed separately.
        if (role.slug === "assessor" && role.is_system && platformIds.has(m.user_id)) return false;
        return (
          role.permissions.includes("assessment.update") || role.permissions.includes("manage_all")
        );
      })
      .map((m) => ({
        id: m.user_id,
        display_name: `${m.display_name || m.user_id.slice(0, 8)} (${m.role_name})`,
      }));
    const platform = isSuperAdmin
      ? data.profiles
          .filter((p) => platformIds.has(p.id) && !members.some((m) => m.id === p.id))
          .map((p) => ({
            id: p.id,
            display_name: `${p.display_name || p.id.slice(0, 8)} (Backspace assessor)`,
          }))
      : [];
    return [...members, ...platform];
  }, [team.data, data.roles, data.profiles, isSuperAdmin]);
  const update = (values: Partial<AssessmentInput>) => setForm((f) => ({ ...f, ...values }));
  // The last completed assessment, or else the latest prior result entered in History.
  const priorEntered = usePriorResults(form.organization_id).rows.at(-1);
  const priorSuggestion =
    suggestPrior(
      data.assessments as any[],
      data.scoreRuns as any[],
      form.organization_id,
      assessment?.id,
    ) ??
    (priorEntered
      ? {
          reference: priorEntered.assessment_reference,
          score: Number(priorEntered.bati_score),
        }
      : null);
  const setTeam = (key: string, value: string) =>
    setForm((f) => ({ ...f, assessment_team: { ...(f.assessment_team ?? {}), [key]: value } }));
  const setScope = (index: number, patch: Partial<ScopeItem>) =>
    setForm((f) => ({
      ...f,
      scope_checklist: (f.scope_checklist ?? normaliseScope([])).map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    }));

  // Optional spreadsheet of control scores, imported straight after the assessment is saved.
  const importRun = useServerFn(importEvaluations);
  const [importPlan, setImportPlan] = useState<ImportPlan | null>(null);
  const [importFileName, setImportFileName] = useState("");
  const [importError, setImportError] = useState("");
  const [importChecking, setImportChecking] = useState(false);
  const importInputs = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of data.controls as any[])
      counts.set(c.methodology_version_id, (counts.get(c.methodology_version_id) ?? 0) + 1);
    const versionId =
      assessment?.methodology_version_id ??
      [...counts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0];
    const services = new Map(data.services.map((sv: any) => [sv.id, sv.name ?? sv.code ?? ""]));
    const controls: ImportControl[] = (data.controls as any[])
      .filter((c) => c.methodology_version_id === versionId)
      .map((c) => ({
        id: c.id,
        code: c.control_id,
        requirement: c.requirement ?? "",
        service: String(services.get(c.service_id) ?? ""),
        risk_class: c.risk_class ?? "",
      }));
    const evaluations = assessment
      ? (data.evaluations as any[])
          .filter((e) => e.assessment_id === assessment.id)
          .map((e) => ({ ...e, revision: e.revision ?? 0 }))
      : [];
    const evidence = assessment
      ? ((data as any).evidenceRecords as any[])
          .filter((r) => r.assessment_id === assessment.id && r.reference)
          .map((r) => ({ id: r.id, reference: r.reference }))
      : [];
    const orgId = form.organization_id;
    const registers = {
      aiSystems: ((data as any).aiSystems ?? [])
        .filter((r: any) => r.organization_id === orgId && r.reference)
        .map((r: any) => ({ id: r.id, reference: r.reference })),
      models: ((data as any).models ?? [])
        .filter((r: any) => r.organization_id === orgId && r.reference)
        .map((r: any) => ({ id: r.id, reference: r.reference, ai_system_id: r.ai_system_id })),
      links: assessment
        ? ((data as any).registerLinks ?? []).filter((l: any) => l.assessment_id === assessment.id)
        : [],
    };
    return { controls, evaluations, evidence, registers };
  }, [data, assessment, form.organization_id]);
  const assignedSelf =
    form.lead_id === data.userId || form.additional_assessors.includes(data.userId);
  const canImportNow =
    form.lifecycle_status === "In Progress" && !form.paused && (isSuperAdmin || assignedSelf);

  async function checkImportFile(file: File) {
    setImportChecking(true);
    setImportError("");
    setImportPlan(null);
    setImportFileName(file.name);
    try {
      const rows = readImportTable(await readImportFile(file));
      if (!rows.length) throw new Error("The file has a header row but no control rows.");
      setImportPlan(
        planImport(
          rows,
          importInputs.controls,
          importInputs.evaluations,
          importInputs.evidence,
          importInputs.registers,
        ),
      );
    } catch (e) {
      setImportError(e instanceof Error ? e.message : "The file could not be read.");
    } finally {
      setImportChecking(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const valid = assessmentSchema.safeParse({
      ...form,
      assessment_team: normaliseTeam(form.assessment_team),
    });
    if (!valid.success) {
      setError(valid.error.issues[0]?.message ?? "Check the form");
      return;
    }
    const toImport = importPlan?.changes ?? [];
    const toLink = importPlan?.links ?? [];
    if (importPlan?.errors.length) {
      setError("Fix the errors in the score spreadsheet, or remove it, before saving.");
      return;
    }
    if ((toImport.length || toLink.length) && !canImportNow) {
      setError(
        "To import the scores now, set the status to In Progress and assign yourself as an assessor. Or remove the file and import later from the assessment's controls page.",
      );
      return;
    }
    setBusy(true);
    try {
      const saved = await save({ data: valid.data });
      let message = "";
      if (toImport.length || toLink.length) {
        try {
          const result = await importRun({
            data: {
              assessment_id: saved.id,
              rows: toImport.map(({ previous: _previous, ...row }) => row),
              links: toLink.map(({ reference: _reference, ...link }) => link),
            },
          });
          message = `Assessment saved and ${result.saved} control scores imported${
            result.linked ? `, with ${result.linked} AI system/model links` : ""
          }. The score has been calculated.`;
        } catch (importFailure) {
          message = `Assessment saved, but the scores were not imported: ${
            importFailure instanceof Error ? importFailure.message : "unknown error"
          }. Nothing was imported; open the assessment's controls page and use Import from spreadsheet to try again.`;
        }
      }
      await queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
      if (message) onMessage?.(message);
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
                    sector: (organizations.find((o) => o.id === e.target.value)?.sector ??
                      "") as Sector,
                    lead_id: "",
                    additional_assessors: [],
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
                <p className="text-xs text-muted-foreground">
                  {team.isLoading
                    ? "Loading your team…"
                    : "No one in this organisation can be assigned yet. Invite members with the Assessor role under User management."}
                </p>
              )}
            </div>
          </fieldset>
          <p className="text-xs text-muted-foreground">
            Assign your own team to run a self-assessment. Its reports are labelled
            &ldquo;Self-assessment&rdquo;.
            {isSuperAdmin
              ? " Assigning only Backspace assessors makes it an independent assessment."
              : ""}
          </p>
          {!isSuperAdmin && (
            <label className="check-field">
              <input
                type="checkbox"
                checked={!!form.independent_requested}
                onChange={(e) => update({ independent_requested: e.target.checked })}
              />
              Request an independent Backspace AI Trust assessor instead (reports will be labelled
              &ldquo;Independent assessment&rdquo;)
            </label>
          )}
          <details className="rounded-md border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              Assessment governance: type, prior assessment, team and scope checklist
              <span className="ml-2 font-normal text-muted-foreground">
                Optional · shown on the reports
              </span>
            </summary>
            <div className="mt-3 space-y-4">
              <div className="form-two-columns">
                <label className="field">
                  Assessment type
                  <select
                    value={form.assessment_type ?? "Initial"}
                    onChange={(e) =>
                      update({
                        assessment_type: e.target.value as AssessmentInput["assessment_type"],
                      })
                    }
                  >
                    {ASSESSMENT_TYPES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <div />
                <label className="field">
                  Prior assessment ID
                  <input
                    maxLength={80}
                    value={form.prior_assessment_reference ?? ""}
                    onChange={(e) => update({ prior_assessment_reference: e.target.value })}
                    placeholder="e.g. BATI-2025-…"
                  />
                </label>
                <label className="field">
                  Prior BATI score
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.1"
                    value={form.prior_bati_score ?? ""}
                    onChange={(e) =>
                      update({
                        prior_bati_score: e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </label>
              </div>
              {priorSuggestion && priorSuggestion.reference !== form.prior_assessment_reference && (
                <p className="text-xs text-muted-foreground">
                  Last completed assessment for this organisation: {priorSuggestion.reference}
                  {priorSuggestion.score != null
                    ? ` (score ${priorSuggestion.score.toFixed(1)})`
                    : ""}
                  .{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() =>
                      update({
                        prior_assessment_reference: priorSuggestion.reference,
                        prior_bati_score: priorSuggestion.score,
                      })
                    }
                  >
                    Use it as the prior assessment
                  </button>
                </p>
              )}
              <fieldset>
                <legend className="mb-2 text-xs">
                  Assessment team (names as they should appear on the reports)
                </legend>
                <div className="form-two-columns">
                  {TEAM_ROLES.map((r) => (
                    <label key={r.key} className="field">
                      {r.label}
                      <input
                        maxLength={160}
                        value={form.assessment_team?.[r.key] ?? ""}
                        onChange={(e) => setTeam(r.key, e.target.value)}
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="mb-2 text-xs">Scope check: what this assessment covers</legend>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left">
                        <th className="p-1.5">Scope element</th>
                        <th className="p-1.5">Included?</th>
                        <th className="p-1.5">Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(form.scope_checklist ?? normaliseScope([])).map((item, i) => (
                        <tr key={item.element} className="border-b">
                          <td className="p-1.5">{item.element}</td>
                          <td className="p-1.5">
                            <select
                              aria-label={`${item.element} included`}
                              value={item.included == null ? "" : item.included ? "yes" : "no"}
                              onChange={(e) =>
                                setScope(i, {
                                  included: e.target.value === "" ? null : e.target.value === "yes",
                                })
                              }
                            >
                              <option value="">—</option>
                              <option value="yes">Yes</option>
                              <option value="no">No</option>
                            </select>
                          </td>
                          <td className="p-1.5">
                            <input
                              aria-label={`${item.element} notes`}
                              className="w-full rounded border px-2 py-1"
                              maxLength={500}
                              value={item.notes}
                              onChange={(e) => setScope(i, { notes: e.target.value })}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </fieldset>
            </div>
          </details>
          <fieldset className="rounded-md border p-3">
            <legend className="px-1 text-sm font-medium">
              Import scores from a spreadsheet (optional)
            </legend>
            <p className="mb-2 text-xs text-muted-foreground">
              Already scored the controls in Excel? Download the template, fill it in and attach it
              here; the scores are imported when you save. Leave Evidence reference empty for a new
              assessment. You can also import later from the assessment&apos;s controls page.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!importInputs.controls.length}
                onClick={() =>
                  void downloadImportTemplate(
                    templateRows(
                      importInputs.controls,
                      importInputs.evaluations,
                      importInputs.evidence,
                      importInputs.registers,
                    ),
                    `BATI-${assessment?.reference ?? "new-assessment"}-controls`,
                    "xlsx",
                  ).catch((e: unknown) =>
                    setImportError(e instanceof Error ? e.message : "Template unavailable"),
                  )
                }
              >
                <FileSpreadsheet /> Download Excel template
              </Button>
              <label className="text-sm">
                <span className="sr-only">Score spreadsheet</span>
                <input
                  type="file"
                  accept={IMPORT_FILE_ACCEPT}
                  className="text-sm"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void checkImportFile(file);
                  }}
                />
              </label>
              {importPlan && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setImportPlan(null);
                    setImportFileName("");
                  }}
                >
                  Remove file
                </Button>
              )}
            </div>
            {importChecking && <p className="mt-2 text-sm">Checking {importFileName}…</p>}
            {importError && (
              <p role="alert" className="form-error mt-2">
                {importError}
              </p>
            )}
            {importPlan && (
              <div className="mt-2 space-y-1 text-sm">
                <p>
                  <strong>{importFileName}</strong>: {importPlan.changes.length} controls to import,{" "}
                  {importPlan.skipped} skipped (no applicability)
                  {importPlan.unchanged ? `, ${importPlan.unchanged} unchanged` : ""}
                  {importPlan.links.length
                    ? `, ${importPlan.links.length} AI system/model links to add`
                    : ""}
                  .
                </p>
                {importPlan.errors.length > 0 && (
                  <ul className="form-error max-h-32 list-disc overflow-y-auto pl-5">
                    {importPlan.errors.slice(0, 20).map((issue, i) => (
                      <li key={i}>
                        Row {issue.row}
                        {issue.code ? ` (${issue.code})` : ""}: {issue.message}
                      </li>
                    ))}
                    {importPlan.errors.length > 20 && (
                      <li>and {importPlan.errors.length - 20} more</li>
                    )}
                  </ul>
                )}
                {importPlan.changes.length > 0 && !importPlan.errors.length && !canImportNow && (
                  <p className="text-amber-700">
                    To import on save, set the status to In Progress and assign yourself as the lead
                    or an additional assessor.
                  </p>
                )}
              </div>
            )}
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
