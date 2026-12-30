import type { Sector } from "@/features/bati/scoring-config";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { DashboardRole } from "@/features/bati/model";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ArrowUpRight, Pencil, History, Save, X, Trash2, Play, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel, Progress, Empty } from "./primitives";
import { usePriorResults } from "./prior-results";
import {
  copyAssessmentInputs,
  deleteAssessment,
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
import {
  newAssessmentDates,
  planStart,
  prefillForOrganisation,
  type Prefill,
} from "@/features/assessments/new-assessment";
/** "Jane Doe (Organisation admin)" → "Jane Doe". */
export function personName(displayName: string) {
  return displayName.replace(/\s*\([^)]*\)\s*$/, "").trim();
}
/** Scheduled and In Progress assessments need a lead assessor chosen from the list. */
export function needsLead(form: Pick<AssessmentInput, "lifecycle_status" | "lead_id">) {
  return ["Scheduled", "In Progress"].includes(form.lifecycle_status) && !form.lead_id;
}
/** Explains the missing lead, naming the person when only the report name was typed. */
export function leadMissingMessage(
  form: Pick<AssessmentInput, "lifecycle_status" | "assessment_team">,
  assessors: { id: string; display_name: string }[],
) {
  const typed = form.assessment_team?.["assessment_lead"]?.trim().toLowerCase();
  const match = typed && assessors.find((p) => personName(p.display_name).toLowerCase() === typed);
  return match
    ? `Choose ${personName(match.display_name)} in the "Lead assessor" list (next to Status). The name under Assessment team only appears on the reports; it does not let anyone enter scores.`
    : `Choose a lead assessor in the "Lead assessor" list (next to Status) before setting the assessment to ${form.lifecycle_status}. The name under Assessment team only appears on the reports.`;
}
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
          role={role}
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
  role,
  data,
  organizations,
  isSuperAdmin,
  close,
  onMessage,
}: {
  assessment: Assessment | null;
  role: DashboardRole;
  data: WorkspaceData;
  organizations: WorkspaceData["organizations"];
  isSuperAdmin: boolean;
  close: () => void;
  onMessage?: (message: string) => void;
}) {
  const assignments = data.assignments.filter((a) => a.assessment_id === assessment?.id);
  const today = new Date().toISOString().slice(0, 10);
  const navigate = useNavigate();
  const intent = useRef<"save" | "start">("save");
  // New assessments start today, run 30 days, and take what the platform already knows about
  // the organisation (sector, last assessment's team, scope and checklist).
  const fresh = newAssessmentDates(today);
  const [prefill, setPrefill] = useState<Prefill | null>(() =>
    assessment
      ? null
      : prefillForOrganisation(
          organizations[0]?.id ?? "",
          organizations as any,
          data.assessments as any,
        ),
  );
  const [form, setForm] = useState<AssessmentInput>(() => ({
    ...(assessment ? { id: assessment.id } : {}),
    organization_id: assessment?.organization_id ?? organizations[0]?.id ?? "",
    period: assessment?.period ?? fresh.period,
    reference_date: assessment?.reference_date ?? today,
    sector: (assessment?.sector || organizations[0]?.sector || "") as Sector,
    start_date: assessment?.start_date ?? today,
    end_date: assessment?.end_date ?? fresh.end_date,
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
    ...(assessment ? {} : (prefill?.values ?? {})),
  }));
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const copyForward = useServerFn(copyAssessmentInputs);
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
  // Copy forward: the latest completed assessment of the organisation, into a new assessment
  // (or one with no answers yet). Copied answers are flagged "to confirm".
  const copySource = (data.assessments as any[])
    .filter(
      (a) =>
        a.organization_id === form.organization_id &&
        a.id !== assessment?.id &&
        ["Completed", "Closed"].includes(a.lifecycle_status),
    )
    .sort((a, b) =>
      String(b.reference_date ?? b.updated_at ?? "").localeCompare(
        String(a.reference_date ?? a.updated_at ?? ""),
      ),
    )[0];
  const hasAnswers =
    !!assessment && data.evaluations.some((e) => e.assessment_id === assessment.id);
  const canCopy = !!copySource && !hasAnswers;
  const [copyAnswers, setCopyAnswers] = useState(true);
  const setTeam = (key: string, value: string) =>
    setForm((f) => ({ ...f, assessment_team: { ...(f.assessment_team ?? {}), [key]: value } }));
  const setScope = (index: number, patch: Partial<ScopeItem>) =>
    setForm((f) => ({
      ...f,
      scope_checklist: (f.scope_checklist ?? normaliseScope([])).map((item, i) =>
        i === index ? { ...item, ...patch } : item,
      ),
    }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    // "Create and start scoring" (new assessments): In Progress, with a lead, then the controls.
    const starting = !assessment && intent.current === "start";
    intent.current = "save";
    let target = form;
    let selfLead = false;
    if (starting) {
      const plan = planStart(
        form,
        data.userId,
        assessors.map((p) => p.id),
      );
      if (!plan.ok) {
        setError(plan.error);
        return;
      }
      target = { ...form, ...plan.values };
      selfLead = plan.selfLead;
    }
    const valid = assessmentSchema.safeParse({
      ...target,
      assessment_team: normaliseTeam(target.assessment_team),
    });
    if (!valid.success) {
      setError(valid.error.issues[0]?.message ?? "Check the form");
      return;
    }
    if (needsLead(target)) {
      setError(leadMissingMessage(target, assessors));
      return;
    }
    setBusy(true);
    try {
      const saved = await save({ data: valid.data });
      if (canCopy && copyAnswers && copySource) {
        try {
          const copied = await copyForward({
            data: { target_id: saved.id, source_id: copySource.id },
          });
          onMessage?.(
            `Assessment saved. ${copied.copied} answers copied from ${copySource.reference} are marked "To confirm" on the controls page.`,
          );
        } catch (copyError) {
          onMessage?.(
            `Assessment saved, but the answers were not copied: ${
              copyError instanceof Error ? copyError.message : "unknown error"
            }`,
          );
        }
      }
      await queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
      close();
      if (starting) {
        if (selfLead) onMessage?.("Assessment started. You are the lead assessor.");
        await navigate({
          to: "/$role/assessments/$id/controls",
          params: { role, id: saved.id },
        });
      }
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
          {!assessment && (
            <p className="flex items-start gap-2 rounded-md bg-secondary p-3 text-sm">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
              <span>
                {prefill?.filled.length
                  ? `Filled in from ${prefill.source ? `the organisation and ${prefill.source}` : "the organisation profile"}: ${prefill.filled.join(", ")}. Dates start today and run 30 days.`
                  : "Dates start today and run 30 days."}{" "}
                Change anything you need, then choose <strong>Create and start scoring</strong> to
                begin straight away, or save it as a draft.
              </span>
            </p>
          )}
          <div className="form-two-columns">
            <label className="field">
              Organisation
              <select
                required
                value={form.organization_id}
                onChange={(e) => {
                  const orgId = e.target.value;
                  if (assessment) {
                    update({
                      organization_id: orgId,
                      sector: (organizations.find((o) => o.id === orgId)?.sector ?? "") as Sector,
                      lead_id: "",
                      additional_assessors: [],
                    });
                    return;
                  }
                  const next = prefillForOrganisation(
                    orgId,
                    organizations as any,
                    data.assessments as any,
                  );
                  setPrefill(next);
                  update({
                    organization_id: orgId,
                    sector: (next.values.sector ?? "") as Sector,
                    scope: next.values.scope ?? "",
                    assessment_team: next.values.assessment_team ?? {},
                    scope_checklist: next.values.scope_checklist ?? normaliseScope([]),
                    assessment_type: next.values.assessment_type ?? "Initial",
                    lead_id: "",
                    additional_assessors: [],
                  });
                }}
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
              Lead assessor (enters the scores)
              <select
                aria-label="Lead assessor"
                value={form.lead_id}
                onChange={(e) => {
                  const person = assessors.find((p) => p.id === e.target.value);
                  update({
                    lead_id: e.target.value,
                    additional_assessors: form.additional_assessors.filter(
                      (id) => id !== e.target.value,
                    ),
                    // Fill the report name too, unless one was already typed.
                    ...(person && !form.assessment_team?.["assessment_lead"]?.trim()
                      ? {
                          assessment_team: {
                            ...(form.assessment_team ?? {}),
                            assessment_lead: personName(person.display_name),
                          },
                        }
                      : {}),
                  });
                }}
              >
                <option value="">Unassigned</option>
                {assessors.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.display_name || p.id.slice(0, 8)}
                  </option>
                ))}
              </select>
              {needsLead(form) && (
                <span className="text-xs text-amber-700 dark:text-amber-400">
                  Choose who leads the assessment before setting it to {form.lifecycle_status}.
                </span>
              )}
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
                      {r.key === "assessment_lead"
                        ? "Assessment Lead (name on the report)"
                        : r.label}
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
                              value={
                                item.included == null
                                  ? ""
                                  : item.included === "Partial"
                                    ? "partial"
                                    : item.included
                                      ? "yes"
                                      : "no"
                              }
                              onChange={(e) =>
                                setScope(i, {
                                  included:
                                    e.target.value === ""
                                      ? null
                                      : e.target.value === "partial"
                                        ? "Partial"
                                        : e.target.value === "yes",
                                })
                              }
                            >
                              <option value="">—</option>
                              <option value="yes">Yes</option>
                              <option value="partial">Partial</option>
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
          {canCopy && (
            <label className="check-field rounded-md border p-3">
              <input
                type="checkbox"
                checked={copyAnswers}
                onChange={(e) => setCopyAnswers(e.target.checked)}
              />
              <span>
                Copy the answers from {copySource.reference} ({copySource.period}): applicability,
                scores, risk class, findings, test results, owners, notes and AI system/model links.
                Each copied answer is marked &ldquo;To confirm&rdquo; until someone checks it; the
                assessment cannot be completed before then. Evidence is not copied because it
                belongs to each assessment.
              </span>
            </label>
          )}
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
            {assessment ? (
              <Button type="submit" disabled={busy}>
                <Save />
                {busy ? "Saving…" : "Save assessment"}
              </Button>
            ) : (
              <>
                <Button
                  type="submit"
                  variant="outline"
                  disabled={busy}
                  onClick={() => (intent.current = "save")}
                >
                  <Save />
                  {form.lifecycle_status === "Draft"
                    ? "Save as draft"
                    : `Save as ${form.lifecycle_status}`}
                </Button>
                <Button type="submit" disabled={busy} onClick={() => (intent.current = "start")}>
                  <Play />
                  {busy ? "Saving…" : "Create and start scoring"}
                </Button>
              </>
            )}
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
