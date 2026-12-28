import { STANDARD_ATTESTATIONS } from "@/features/assessments/governance";
import { Term } from "./term";
import type { GlossaryKey } from "@/features/bati/glossary";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { assessmentWorkspaceQuery, type WorkspaceData } from "@/features/assessments/queries";
import {
  saveBatiScoringInputs,
  signBatiAssessmentRelease,
} from "@/features/assessments/data.functions";
import type { Assessment } from "@/features/assessments/model";
import type { DashboardRole } from "@/features/bati/model";

const definitions = [
  {
    component: "monitoring" as const,
    label: "Monitoring",
    weight: "30%",
    hint: "Monitoring evidence, control dashboards, logs and review records.",
  },
  {
    component: "incident" as const,
    label: "Incident performance",
    weight: "25%",
    hint: "Incident register performance, response and escalation evidence.",
  },
  {
    component: "remediation" as const,
    label: "Remediation performance",
    weight: "25%",
    hint: "Closure timeliness, validation and effectiveness of corrective actions.",
  },
  {
    component: "management" as const,
    label: "Management assurance",
    weight: "20%",
    hint: "Management attestations, committee oversight and board evidence.",
  },
];
type ComponentKey = (typeof definitions)[number]["component"];
type Draft = Record<
  ComponentKey,
  { score: string; justification: string; overrideJustification: string }
>;

export function AssessmentScoringPanel({
  data,
  assessment,
  role,
  canEdit,
  collapsible = false,
}: {
  data: WorkspaceData;
  assessment: Assessment;
  role: DashboardRole;
  canEdit: boolean;
  /** Controls page: fold the panel to one summary line so score entry stays near the top. */
  collapsible?: boolean;
}) {
  // Organisation members who run their own assessment see the score while working on it.
  const canUpdateHere = ((data as any).myOrganizations ?? []).some(
    (o: { id: string; canUpdate: boolean }) => o.id === assessment.organization_id && o.canUpdate,
  );
  const visible =
    role === "client" && !canUpdateHere
      ? assessment.lifecycle_status === "Completed"
      : ["In Progress", "Pending Review", "Completed"].includes(assessment.lifecycle_status);
  const rows = useMemo(
    () => data.oasInputs.filter((row: any) => row.assessment_id === assessment.id),
    [data.oasInputs, assessment.id],
  );
  const currentRunId = assessment.latest_score_run_id ?? null;
  const latest = useMemo(
    () =>
      currentRunId
        ? (data.scoreRuns.find(
            (row: any) => row.id === currentRunId && row.assessment_id === assessment.id,
          ) as any)
        : undefined,
    [data.scoreRuns, assessment.id, currentRunId],
  );
  const suggestions = (data as any).oasSuggestions?.find(
    (item: any) => item.assessment_id === assessment.id,
  );
  const releaseGate = (data as any).releaseGates?.find(
    (item: any) => item.assessment_id === assessment.id,
  );
  const initial = useMemo(
    () =>
      Object.fromEntries(
        definitions.map((d) => {
          const row = rows.find((r: any) => r.component === d.component);
          const suggestion = suggestions?.[d.component];
          return [
            d.component,
            {
              score: row?.is_override
                ? String(row.score)
                : suggestion?.score != null
                  ? String(suggestion.score)
                  : row
                    ? String(row.score)
                    : "",
              justification: row?.justification ?? "",
              overrideJustification: row?.override_justification ?? "",
            },
          ];
        }),
      ) as Draft,
    [rows, suggestions],
  );
  const [draft, setDraft] = useState<Draft>(initial);
  const [reliability, setReliability] = useState(String(assessment.testing_reliability ?? 0.8));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const save = useServerFn(saveBatiScoringInputs),
    queryClient = useQueryClient();
  useEffect(() => {
    setDraft(initial);
    setReliability(String(assessment.testing_reliability ?? 0.8));
  }, [initial, assessment.testing_reliability]);
  if (!visible) return null;
  const update = (key: ComponentKey, values: Partial<Draft[ComponentKey]>) =>
    setDraft((current) => ({ ...current, [key]: { ...current[key], ...values } }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    const value = Number(reliability);
    if (!Number.isFinite(value) || value < 0 || value > 1) {
      setError("Testing reliability must be between 0 and 1.");
      return;
    }
    for (const d of definitions) {
      const item = draft[d.component],
        componentScore = Number(item.score),
        suggestion = suggestions?.[d.component]?.score ?? null;
      if (
        item.score === "" ||
        !Number.isFinite(componentScore) ||
        componentScore < 0 ||
        componentScore > 100
      ) {
        setError(`Enter a valid 0–100 score for ${d.label}.`);
        return;
      }
      if (item.justification.trim().length < 10) {
        setError(`Add a meaningful justification for ${d.label} (at least 10 characters).`);
        return;
      }
      if (
        suggestion !== null &&
        componentScore !== suggestion &&
        item.overrideJustification.trim().length < 10
      ) {
        setError(
          `Explain why you are overriding the ${d.label} recommendation (at least 10 characters).`,
        );
        return;
      }
    }
    setBusy(true);
    try {
      const result = await save({
        data: {
          assessment_id: assessment.id,
          testing_reliability: value,
          components: definitions.map((d) => {
            const suggestion = suggestions?.[d.component]?.score ?? null;
            const isOverride =
              suggestion !== null && Number(draft[d.component].score) !== suggestion;
            return {
              component: d.component,
              score: Number(draft[d.component].score),
              justification: draft[d.component].justification.trim(),
              suggested_score: suggestion,
              suggestion_derivation: suggestions?.[d.component]?.derivation ?? {},
              is_override: isOverride,
              override_justification: isOverride
                ? draft[d.component].overrideJustification.trim()
                : "",
            };
          }),
        },
      });
      await queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
      setMessage(
        result.status === "scored"
          ? "Scoring updated and saved to assessment history."
          : "Inputs saved. The assessment is not yet scored because no control has a score.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save scoring inputs.");
    } finally {
      setBusy(false);
    }
  }
  const body = (
    <>
      {canEdit && (
        <div className="rounded-lg border bg-card p-5">
          <div className="mb-4">
            <h2 className="text-lg font-semibold">Operational assurance inputs</h2>
            <p className="text-sm text-muted-foreground">
              Score each component from 0 to 100 and record the evidence-based justification.
              Weights follow BATI v1.2.
            </p>
          </div>
          <form className="space-y-4" onSubmit={submit}>
            <label className="block max-w-xs text-sm font-medium">
              Testing reliability (0–1)
              <input
                className="mt-1 block w-full rounded-md border bg-background p-2"
                type="number"
                min="0"
                max="1"
                step="0.01"
                value={reliability}
                onChange={(e) => setReliability(e.target.value)}
              />
              <span className="mt-1 block text-xs text-muted-foreground">
                Default: 0.80. Reflects test design, sampling and reproducibility.
              </span>
            </label>
            <div className="grid gap-4 lg:grid-cols-2">
              {definitions.map((d) => (
                <div className="rounded-md border p-4" key={d.component}>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <label className="font-medium" htmlFor={`oas-${d.component}`}>
                      {d.label}
                    </label>
                    <span className="text-xs text-muted-foreground">Weight {d.weight}</span>
                  </div>
                  {suggestions?.[d.component]?.derivation && (
                    <div className="mb-3 rounded-md bg-muted/50 p-3 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong>
                          {suggestions[d.component].score == null
                            ? "No live suggestion available"
                            : `Live suggestion: ${suggestions[d.component].score}/100`}
                        </strong>
                        <span className="text-xs text-muted-foreground">
                          {suggestions[d.component].derivation.successful} /{" "}
                          {suggestions[d.component].derivation.eligible} qualifying records
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {suggestions[d.component].derivation.method}
                      </p>
                      {suggestions[d.component].derivation.breakdown && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Breakdown:{" "}
                          {Object.entries(suggestions[d.component].derivation.breakdown)
                            .map(([k, v]) => `${k.replaceAll("_", " ")}: ${v}`)
                            .join(" · ")}
                        </p>
                      )}
                      {suggestions[d.component].derivation.records?.length > 0 && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Source records:{" "}
                          {suggestions[d.component].derivation.records.slice(0, 5).join(", ")}
                          {suggestions[d.component].derivation.records.length > 5
                            ? ` +${suggestions[d.component].derivation.records.length - 5} more`
                            : ""}
                        </p>
                      )}
                    </div>
                  )}
                  {d.component === "management" && (
                    <p className="mb-3 text-xs text-muted-foreground">
                      No register-derived suggestion is available for management assurance. Enter
                      the assessor's own score and supporting rationale.
                    </p>
                  )}
                  <input
                    id={`oas-${d.component}`}
                    aria-label={`${d.label} score`}
                    className="mb-3 block w-full rounded-md border bg-background p-2"
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    placeholder="Score 0–100"
                    value={draft[d.component].score}
                    onChange={(e) => update(d.component, { score: e.target.value })}
                  />
                  <textarea
                    aria-label={`${d.label} justification`}
                    className="block min-h-20 w-full rounded-md border bg-background p-2 text-sm"
                    placeholder="Assessor justification for the score"
                    value={draft[d.component].justification}
                    onChange={(e) => update(d.component, { justification: e.target.value })}
                  />
                  {suggestions?.[d.component]?.score != null &&
                    Number(draft[d.component].score) !== suggestions[d.component].score && (
                      <label className="mt-2 block text-sm font-medium">
                        Override justification (required)
                        <textarea
                          aria-label={`${d.label} override justification`}
                          className="mt-1 block min-h-20 w-full rounded-md border bg-background p-2 text-sm"
                          placeholder="Explain why the live suggestion is not appropriate"
                          value={draft[d.component].overrideJustification}
                          onChange={(e) =>
                            update(d.component, { overrideJustification: e.target.value })
                          }
                        />
                      </label>
                    )}
                  {rows.find((row: any) => row.component === d.component) && (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Last set by{" "}
                      {data.profiles.find(
                        (profile: any) =>
                          profile.id ===
                          rows.find((row: any) => row.component === d.component)?.set_by,
                      )?.display_name ?? "Authorised user"}{" "}
                      ·{" "}
                      {new Date(
                        rows.find((row: any) => row.component === d.component).set_at,
                      ).toLocaleString()}
                    </p>
                  )}
                </div>
              ))}
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            {message && (
              <p role="status" className="text-sm text-muted-foreground">
                {message}
              </p>
            )}
            <div className="flex justify-end">
              <Button type="submit" disabled={busy}>
                {busy ? "Saving…" : "Save OAS inputs and recompute"}
              </Button>
            </div>
          </form>
        </div>
      )}
      {latest ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-lg font-semibold">BATI assessment results</h2>
              <p className="text-xs text-muted-foreground">
                Computed {new Date(latest.computed_at).toLocaleString()} · Methodology{" "}
                {latest.methodology_version_id}
              </p>
            </div>
            <span className="rounded-full border px-3 py-1 text-sm">{latest.trust_level}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Metric label="Final BATI score" value={latest.final_score} term="final" />
            <Metric label="Trust level" value={latest.trust_level} term="trustLevel" />
            <Metric
              label="Confidence"
              value={`${latest.confidence}% · ${latest.confidence_level}`}
              term="confidence"
            />
            <Metric label="Trust gap" value={latest.trust_gap} term="trustGap" />
            <Metric
              label="Gate cap"
              value={Number(latest.gate_cap) >= 100 ? "None (100)" : latest.gate_cap}
              term="gateCap"
            />
          </div>
          <div className="grid gap-3 md:grid-cols-4">
            <Metric label="Controls (CES) · 70%" value={latest.ces} term="ces" />
            <Metric label="Evidence (EAS) · 20%" value={latest.eas} term="eas" />
            <Metric label="Operations (OAS) · 10%" value={latest.oas} term="oas" />
            <Metric label="Raw BATI score" value={latest.raw_score} term="raw" />
          </div>
          <div className="grid gap-5 xl:grid-cols-2">
            <div className="rounded-lg border bg-card p-4">
              <h3 className="mb-3 font-semibold">10 service scores</h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={latest.service_scores ?? []}
                    margin={{ top: 8, right: 8, left: -18, bottom: 48 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis
                      dataKey="code"
                      angle={-35}
                      textAnchor="end"
                      interval={0}
                      height={58}
                      tick={{ fontSize: 10 }}
                    />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar
                      dataKey="combined"
                      name="Combined score"
                      fill="var(--primary)"
                      radius={[3, 3, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <h3 className="mb-3 font-semibold">5 trust dimensions</h3>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={latest.dimension_scores ?? []}
                    layout="vertical"
                    margin={{ top: 8, right: 12, left: 12, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                    <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 10 }} />
                    <YAxis type="category" dataKey="name" width={145} tick={{ fontSize: 10 }} />
                    <Tooltip />
                    <Bar
                      dataKey="combined"
                      name="Combined score"
                      fill="var(--secondary-foreground)"
                      radius={[0, 3, 3, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="rounded-lg border bg-card p-4">
              <h3 className="font-semibold">Assessment completeness</h3>
              <p className="mt-2 text-2xl font-semibold">{latest.completeness?.percent ?? 0}%</p>
              <p className="text-sm text-muted-foreground">
                {latest.completeness?.scored ?? 0} of {latest.completeness?.applicable ?? 0}{" "}
                applicable controls scored
              </p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary"
                  style={{ width: `${latest.completeness?.percent ?? 0}%` }}
                />
              </div>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <h3 className="font-semibold">Gate cap and responsible controls</h3>
              <p className="mt-2 text-2xl font-semibold">{latest.gate_cap}</p>
              <p className="text-sm text-muted-foreground">
                {latest.gate_reason ?? "No gate cap triggered."}
              </p>
              {Array.isArray(latest.gate_controls) && latest.gate_controls.length > 0 && (
                <ul className="mt-3 list-disc pl-5 text-sm">
                  {latest.gate_controls.map((id: string) => (
                    <li key={id}>{id}</li>
                  ))}
                </ul>
              )}
              {Array.isArray(latest.critical_incidents) && latest.critical_incidents.length > 0 && (
                <div className="mt-3 text-sm">
                  <strong>Critical incidents beyond containment deadline</strong>
                  <ul className="list-disc pl-5">
                    {latest.critical_incidents.map((id: string) => (
                      <li key={id}>{id}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
          <div className="rounded-lg border bg-card p-4">
            <h3 className="font-semibold">What blocks a higher score?</h3>
            {Array.isArray(latest.blockers) && latest.blockers.length > 0 ? (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {latest.blockers.map((item: string, i: number) => (
                  <li key={i}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                No blocking issues were identified by the current scoring rules.
              </p>
            )}
          </div>
          {data.scoreRuns.filter(
            (row: any) => row.assessment_id === assessment.id && row.id !== currentRunId,
          ).length > 0 && (
            <div className="rounded-lg border bg-card p-4">
              <h3 className="mb-3 font-semibold">Score history</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="p-2">Computed</th>
                      <th className="p-2">Final score</th>
                      <th className="p-2">Trust level</th>
                      <th className="p-2">Confidence</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.scoreRuns
                      .filter(
                        (row: any) =>
                          row.assessment_id === assessment.id && row.id !== currentRunId,
                      )
                      .sort(
                        (a: any, b: any) =>
                          new Date(b.computed_at).getTime() - new Date(a.computed_at).getTime(),
                      )
                      .map((row: any) => (
                        <tr className="border-b" key={row.id}>
                          <td className="p-2">{new Date(row.computed_at).toLocaleString()}</td>
                          <td className="p-2">{row.final_score}</td>
                          <td className="p-2">{row.trust_level}</td>
                          <td className="p-2">
                            {row.confidence} · {row.confidence_level}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-lg border bg-card p-5">
          <h2 className="font-semibold">BATI assessment results</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Not yet scored. A score will appear after control evaluations and all four justified OAS
            inputs are available.
          </p>
          {data.scoreRuns.filter((row: any) => row.assessment_id === assessment.id).length > 0 && (
            <div className="mt-4">
              <h3 className="font-medium">Previous score history</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {data.scoreRuns
                  .filter((row: any) => row.assessment_id === assessment.id)
                  .sort(
                    (a: any, b: any) =>
                      new Date(b.computed_at).getTime() - new Date(a.computed_at).getTime(),
                  )
                  .map((row: any) => (
                    <li key={row.id} className="flex flex-wrap justify-between gap-2">
                      <span>{new Date(row.computed_at).toLocaleString()}</span>
                      <span>
                        {row.final_score} · {row.trust_level}
                      </span>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {releaseGate && (
        <ReleaseGatePanel
          gate={releaseGate}
          events={
            (data as any).releaseEvents?.filter(
              (event: any) => event.assessment_id === assessment.id,
            ) ?? []
          }
          assessment={assessment}
          role={role}
        />
      )}
    </>
  );
  if (!collapsible)
    return (
      <section id="results" className="mb-6 space-y-5" aria-label="BATI scoring and results">
        {body}
      </section>
    );
  const release =
    releaseGate?.release_status === "READY"
      ? "Ready for issue"
      : releaseGate
        ? "Not ready for issue"
        : null;
  return (
    <details
      id="results"
      className="scoring-summary mb-6 rounded-lg border bg-card"
      aria-label="BATI scoring and results"
    >
      <summary className="cursor-pointer p-5">
        <h2 className="inline text-lg font-semibold">Score and release</h2>
        <span className="ml-2 text-sm text-muted-foreground">
          {[
            latest ? `BATI ${latest.final_score} · ${latest.trust_level}` : "Not scored yet",
            release,
            canEdit ? "operational inputs and sign-offs inside" : null,
          ]
            .filter(Boolean)
            .join(" · ")}{" "}
          · click to expand
        </span>
      </summary>
      <div className="space-y-5 px-5 pb-5">{body}</div>
    </details>
  );
}
function Metric({
  label,
  value,
  term,
}: {
  label: string;
  value: string | number | null | undefined;
  term?: GlossaryKey;
}) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <p className="text-xs text-muted-foreground">
        {term ? <Term k={term}>{label}</Term> : label}
      </p>
      <p className="mt-2 text-xl font-semibold">{value ?? "—"}</p>
    </div>
  );
}

function ReleaseGatePanel({
  gate,
  events,
  assessment,
  role,
}: {
  gate: any;
  events: any[];
  assessment: Assessment;
  role: DashboardRole;
}) {
  const [attestation, setAttestation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const sign = useServerFn(signBatiAssessmentRelease);
  const queryClient = useQueryClient();
  const nextType = gate.next_signoff_type as string | undefined;
  const labels: Record<string, string> = {
    assessor: "Assessor",
    independent_reviewer: "Independent Reviewer",
    management_attestation: "Management Attestation",
    board_committee: "Board/Committee",
  };
  const fixHref = (target: string) =>
    target === "evidence"
      ? "/" + role + "/evidence"
      : target === "release-signoffs"
        ? "#release-signoffs"
        : "/" + role + "/assessments/" + assessment.id + "/results#results";
  // Pre-fill the workbook's standard attestation for the stage that is due; signers can edit it.
  useEffect(() => {
    setAttestation(nextType ? (STANDARD_ATTESTATIONS[nextType] ?? "") : "");
  }, [nextType]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (attestation.trim().length < 20) {
      setError("Enter an attestation of at least 20 characters.");
      return;
    }
    if (!nextType) return;
    setBusy(true);
    try {
      await sign({
        data: {
          assessment_id: assessment.id,
          signoff_type: nextType as
            "assessor" | "independent_reviewer" | "management_attestation" | "board_committee",
          attestation_text: attestation.trim(),
        },
      });
      await queryClient.invalidateQueries({ queryKey: assessmentWorkspaceQuery.queryKey });
      setMessage("Sign-off recorded against the current result snapshot.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to record sign-off.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      id="release-signoffs"
      className="space-y-4 rounded-lg border bg-card p-5"
      aria-label="Formal release gate"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Formal issue release gate</h2>
          <p className="text-sm text-muted-foreground">
            Seven mandatory conditions. Every sign-off is bound to the SHA-256 hash of the result
            snapshot.
          </p>
        </div>
        <span
          className={
            gate.release_status === "READY"
              ? "rounded-full border border-emerald-600 px-3 py-1 text-sm font-semibold text-emerald-700"
              : "rounded-full border border-amber-600 px-3 py-1 text-sm font-semibold text-amber-700"
          }
        >
          {gate.release_status === "READY" ? "READY" : "NOT READY FOR FORMAL ISSUE"}
        </span>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {(gate.checks ?? []).map((check: any) => (
          <div
            key={check.key}
            className="flex items-start justify-between gap-3 rounded-md border p-3"
          >
            <div className="min-w-0">
              <p className="font-medium">{check.label}</p>
              <p className="mt-1 text-xs text-muted-foreground">{check.detail}</p>
              <a
                className="mt-2 inline-block text-xs font-medium text-primary underline underline-offset-2"
                href={fixHref(check.fix_target)}
              >
                Fix this condition
              </a>
            </div>
            <span
              className={
                check.status === "PASS"
                  ? "shrink-0 rounded px-2 py-1 text-xs font-semibold bg-emerald-100 text-emerald-800"
                  : "shrink-0 rounded px-2 py-1 text-xs font-semibold bg-amber-100 text-amber-900"
              }
            >
              {check.status}
            </span>
          </div>
        ))}
      </div>
      <div className="space-y-3">
        <h3 className="font-semibold">Ordered sign-offs</h3>
        <ol className="space-y-2">
          {["assessor", "independent_reviewer", "management_attestation", "board_committee"].map(
            (type, index) => {
              const signed = (gate.signoffs ?? [])
                .filter((item: any) => item.signoff_type === type)
                .sort(
                  (a: any, b: any) =>
                    new Date(b.signed_at).getTime() - new Date(a.signed_at).getTime(),
                );
              const latestSignoff = signed[0];
              const isValid =
                latestSignoff?.status === "SIGNED" &&
                latestSignoff.snapshot_hash === gate.snapshot_hash;
              return (
                <li key={type} className="rounded-md border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong>
                      {index + 1}. {labels[type]}
                    </strong>
                    <span
                      className={
                        isValid
                          ? "text-xs font-semibold text-emerald-700"
                          : "text-xs font-semibold text-amber-700"
                      }
                    >
                      {isValid ? "SIGNED" : "PENDING"}
                    </span>
                  </div>
                  {latestSignoff && (
                    <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                      <p>
                        {latestSignoff.signer_name ?? "Authorised signer"} ·{" "}
                        {new Date(latestSignoff.signed_at).toLocaleString()}
                      </p>
                      <p className="break-all">Snapshot SHA-256: {latestSignoff.snapshot_hash}</p>
                      {latestSignoff.status === "INVALIDATED" && (
                        <p className="text-destructive">
                          Invalidated: {latestSignoff.invalidation_reason}
                        </p>
                      )}
                    </div>
                  )}
                </li>
              );
            },
          )}
        </ol>
      </div>
      {gate.can_sign_next && nextType && (
        <form onSubmit={submit} className="space-y-3 rounded-md border p-4">
          <div>
            <h3 className="font-semibold">Your next available sign-off: {labels[nextType]}</h3>
            <p className="text-xs text-muted-foreground">
              You can sign only the next stage. The independent reviewer must be a different person
              from the assessor.
            </p>
          </div>
          <textarea
            className="block min-h-24 w-full rounded-md border bg-background p-3 text-sm"
            minLength={20}
            maxLength={5000}
            required
            value={attestation}
            onChange={(e) => setAttestation(e.target.value)}
            placeholder="Enter the formal attestation for this result snapshot."
            aria-describedby="attestation-help"
          />
          <p id="attestation-help" className="text-xs text-muted-foreground">
            Pre-filled with the BATI standard attestation for this stage. Edit it if needed.
          </p>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {message && (
            <p role="status" className="text-sm text-muted-foreground">
              {message}
            </p>
          )}
          <div className="flex justify-end">
            <Button type="submit" disabled={busy}>
              {busy ? "Recording…" : "Record sign-off"}
            </Button>
          </div>
        </form>
      )}
      {!gate.can_sign_next && nextType && (
        <p className="text-sm text-muted-foreground">
          Awaiting an authorised {labels[nextType]} signer. The server enforces organisation role
          permissions and sign-off order.
        </p>
      )}
      {!nextType && (
        <p className="text-sm text-muted-foreground">
          All four sign-off stages are recorded for the current result snapshot.
        </p>
      )}
      {events.length > 0 && (
        <div className="space-y-2 border-t pt-3">
          <h3 className="font-semibold">Release audit history</h3>
          <ul className="space-y-2">
            {events.slice(0, 10).map((event: any) => (
              <li key={event.id} className="rounded-md bg-muted/40 p-3 text-xs">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong>{event.event_type.replaceAll("_", " ")}</strong>
                  <span className="text-muted-foreground">
                    {new Date(event.created_at).toLocaleString()}
                  </span>
                </div>
                <p className="mt-1 text-muted-foreground">{event.reason}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {gate.snapshot_hash && (
        <p className="break-all text-xs text-muted-foreground">
          Current result snapshot SHA-256: {gate.snapshot_hash}
        </p>
      )}
    </section>
  );
}
