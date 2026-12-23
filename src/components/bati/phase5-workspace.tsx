import { useMemo, useState } from "react";
import {
  Line,
  LineChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import type { Phase5WorkspaceData } from "@/features/assessments/queries";
import { sourceMethodology } from "@/features/assessments/model";
import { simulateBati, type ProjectedControl } from "@/features/assessments/simulator";
import { selectIssuedAssessments } from "@/features/assessments/phase5";
import type { BatiScoreInput } from "@/features/assessments/scoring";
import { Panel, Empty } from "./primitives";
import { mergeHistory } from "@/features/assessments/history";
import { PriorResultsSection, usePriorResults } from "./prior-results";

type Projection = { selected: boolean; controlScore: number; evidenceScore: number };
type ProjectionMap = Record<string, Projection>;

export function Phase5Workspace({ data }: { data: Phase5WorkspaceData }) {
  const [organizationId, setOrganizationId] = useState(data.organizations[0]?.id ?? "");
  const [assessmentId, setAssessmentId] = useState("");
  const [projections, setProjections] = useState<ProjectionMap>({});
  const [simulation, setSimulation] = useState<ReturnType<typeof simulateBati> | null>(null);
  const [simulationError, setSimulationError] = useState("");
  const issued = useMemo(
    () => selectIssuedAssessments(data.assessments, data.releaseStates ?? [], data.scoreRuns),
    [data.assessments, data.releaseStates, data.scoreRuns],
  );
  const history = issued
    .filter((item) => item.assessment.organization_id === organizationId)
    .sort((a, b) =>
      String(a.assessment.reference_date ?? "").localeCompare(
        String(b.assessment.reference_date ?? ""),
      ),
    );
  const latest = history.at(-1),
    previous = history.at(-2);
  const prior = usePriorResults(organizationId);
  // Issued results and entered prior results on one timeline.
  const chartRows = mergeHistory(
    history.map(({ assessment, run }) => ({
      date: String(assessment.reference_date ?? assessment.period ?? ""),
      reference: assessment.reference ?? "",
      score: Number(run.final_score),
    })),
    prior.rows,
  );
  const lastPoint = chartRows.at(-1),
    previousPoint = chartRows.at(-2);
  const eligible = data.assessments.filter(
    (a: any) => a.lifecycle_status !== "Draft" && a.lifecycle_status !== "Closed",
  );
  const assessment: any = eligible.find((a) => a.id === assessmentId) ?? eligible[0];
  const controls = data.controls.filter(
    (c) => c.methodology_version_id === assessment?.methodology_version_id,
  );
  const evaluations = data.evaluations.filter((e) => e.assessment_id === assessment?.id);
  const simulatableControls = controls.filter((c) =>
    evaluations.some((row) => row.control_id === c.id && row.applicability === "Yes"),
  );
  const selected: ProjectedControl[] = simulatableControls
    .filter((c) => projections[c.id]?.selected)
    .map((c) => ({
      controlId: c.id,
      controlScore: projections[c.id]!.controlScore,
      evidenceScore: projections[c.id]!.evidenceScore,
    }));

  function buildInput(): BatiScoreInput {
    if (!assessment) throw new Error("Select an assessment first.");
    if (!assessment.reference_date)
      throw new Error("Set the assessment reference date before simulation.");
    const persistedOas = data.oasInputs.filter((row) => row.assessment_id === assessment.id);
    const suggestions = data.oasSuggestions.find((row) => row.assessment_id === assessment.id);
    const required = ["monitoring", "incident", "remediation", "management"];
    const oas = required.flatMap((component: string) => {
      const row = persistedOas.find((item) => item.component === component);
      if (component === "management") return row ? [row] : [];
      if (row?.is_override) return [row];
      const suggestion = suggestions?.[component as "monitoring" | "incident" | "remediation"];
      if (suggestion?.score !== null && suggestion?.score !== undefined)
        return [
          {
            component,
            score: suggestion.score,
            justification: row?.justification ?? "Derived from current operational registers.",
            set_by: row?.set_by ?? "register-derived",
          },
        ];
      return row ? [row] : [];
    });
    if (required.some((component) => !oas.some((row) => row.component === component)))
      throw new Error("All four effective OAS inputs must be available before simulation.");
    const links = data.registerLinks.filter((link) => link.assessment_id === assessment.id);
    const incidents = data.incidents
      .filter((row) => row.organization_id === assessment.organization_id)
      .map((row) => ({
        ...row,
        control_ids: links
          .filter(
            (link) =>
              (link.entity_type === "incident" && link.entity_id === row.id) ||
              (link.entity_type === "ai_system" && link.entity_id === row.ai_system_id),
          )
          .map((link) => link.control_id),
      }));
    return {
      assessment: {
        id: assessment.id,
        sector: assessment.sector,
        methodology_version_id: assessment.methodology_version_id,
        reference_date: assessment.reference_date,
        end_date: assessment.end_date,
      },
      controls,
      evaluations,
      evidence: data.evidenceRecords.filter((row) => row.assessment_id === assessment.id),
      oasInputs: oas.map((row) => ({
        component: row.component,
        score: Number(row.score),
        justification: row.justification,
        set_by: row.set_by,
      })),
      incidents,
      testingReliability: assessment.testing_reliability ?? 0.8,
      asOf: assessment.reference_date,
    } as BatiScoreInput;
  }
  function runSimulation() {
    try {
      setSimulationError("");
      if (!selected.length) throw new Error("Select at least one control.");
      setSimulation(simulateBati(buildInput(), selected));
    } catch (error) {
      setSimulation(null);
      setSimulationError(error instanceof Error ? error.message : "Unable to simulate.");
    }
  }
  function updateProjection(id: string, patch: Partial<Projection>) {
    setProjections((current) => ({
      ...current,
      [id]: { selected: false, controlScore: 2, evidenceScore: 2, ...current[id], ...patch },
    }));
    setSimulation(null);
  }

  return (
    <div className="space-y-6">
      <div className="page-heading">
        <div>
          <h1>History & remediation simulator</h1>
          <p>Issued-assessment movement and isolated what-if scoring. No forecasts.</p>
        </div>
      </div>
      <Panel title="Organisation score history">
        <div className="max-w-md">
          <label className="field">
            Organisation
            <select value={organizationId} onChange={(e) => setOrganizationId(e.target.value)}>
              <option value="">Choose an organisation</option>
              {data.organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!chartRows.length ? (
          <Empty
            title="No formally issued assessments"
            description="Only assessments with a current READY release gate and matching score revision appear here. Organisation administrators can add results issued before this platform below."
          />
        ) : (
          <>
            <div className="grid gap-4 md:grid-cols-3 mt-5">
              <Metric
                label={`Latest score (${lastPoint!.source.toLowerCase()})`}
                value={lastPoint!.score.toFixed(1)}
              />
              <Metric
                label="Previous score"
                value={previousPoint ? previousPoint.score.toFixed(1) : "—"}
              />
              <Metric
                label="Observed movement"
                value={
                  previousPoint
                    ? (lastPoint!.score - previousPoint.score > 0 ? "+" : "") +
                      (lastPoint!.score - previousPoint.score).toFixed(1)
                    : "—"
                }
              />
            </div>
            <div
              className="mt-6 h-72 w-full"
              role="img"
              aria-label="BATI score movement across formally issued assessments"
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartRows} margin={{ top: 12, right: 20, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="date" />
                  <YAxis domain={[0, 100]} />
                  <Tooltip
                    formatter={(value, _name, item) => [
                      Number(value).toFixed(1),
                      `BATI score (${(item?.payload as { source?: string })?.source ?? "Issued"})`,
                    ]}
                  />
                  <Line
                    type="monotone"
                    dataKey="score"
                    name="BATI score"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="text-xs text-muted-foreground">
              Each point is a formally issued assessment or a prior result entered by the
              organisation (marked as entered). Drafts, in-progress assessments, stale score runs
              and invalidated releases are excluded.
            </p>
            {previous && latest && (
              <div className="grid gap-5 lg:grid-cols-2 mt-6">
                <ScoreComparison
                  title="Service comparison"
                  before={previous.run.service_scores}
                  after={latest.run.service_scores}
                />
                <ScoreComparison
                  title="Dimension comparison"
                  before={previous.run.dimension_scores}
                  after={latest.run.dimension_scores}
                />
              </div>
            )}
          </>
        )}
        {organizationId && (
          <PriorResultsSection
            organizationId={organizationId}
            rows={prior.rows}
            reload={prior.reload}
          />
        )}
      </Panel>
      <Panel title="Remediation simulator">
        <p className="text-sm text-muted-foreground mb-4">
          Select controls and enter projected control and evidence scores (0–4). The existing BATI
          calculation runs on detached in-memory copies only.
        </p>
        <div className="max-w-xl">
          <label className="field">
            Assessment
            <select
              value={assessment?.id ?? ""}
              onChange={(e) => {
                setAssessmentId(e.target.value);
                setProjections({});
                setSimulation(null);
              }}
            >
              <option value="">Choose an assessment</option>
              {eligible.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.reference} ·{" "}
                  {data.organizations.find((o) => o.id === a.organization_id)?.name ??
                    "Organisation"}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!assessment ? (
          <Empty
            title="No assessments available"
            description="An assessment with saved control responses is required."
          />
        ) : (
          <>
            <div className="table-scroll mt-5">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Select</th>
                    <th>Control</th>
                    <th>Current</th>
                    <th>Projected control</th>
                    <th>Projected evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {simulatableControls.map((control) => {
                    const evaluation = evaluations.find((row) => row.control_id === control.id);
                    const current = projections[control.id] ?? {
                      selected: false,
                      controlScore: evaluation?.score ?? 0,
                      evidenceScore: Number(
                        data.evidenceRecords.find((row) => row.id === evaluation?.evidence_id)
                          ?.evidence_score ?? 0,
                      ),
                    };
                    return (
                      <tr key={control.id}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={"Include " + control.control_id}
                            checked={current.selected}
                            onChange={(e) =>
                              updateProjection(control.id, { selected: e.target.checked })
                            }
                          />
                        </td>
                        <td>
                          <strong>{control.control_id}</strong>
                          <small className="block text-muted-foreground">
                            {sourceMethodology.services.find((s) => s.id === control.service_id)
                              ?.name ?? "BATI control"}
                          </small>
                        </td>
                        <td>{evaluation?.score ?? "—"} / 4</td>
                        <td>
                          <select
                            aria-label={"Projected control score " + control.control_id}
                            value={current.controlScore}
                            onChange={(e) =>
                              updateProjection(control.id, { controlScore: Number(e.target.value) })
                            }
                          >
                            {[0, 1, 2, 3, 4].map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <select
                            aria-label={"Projected evidence score " + control.control_id}
                            value={current.evidenceScore}
                            onChange={(e) =>
                              updateProjection(control.id, {
                                evidenceScore: Number(e.target.value),
                              })
                            }
                          >
                            {[0, 1, 2, 3, 4].map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between gap-3 mt-4">
              <span className="text-sm text-muted-foreground">
                {selected.length} controls selected
              </span>
              <Button onClick={runSimulation} disabled={!selected.length}>
                Run simulation
              </Button>
            </div>
            {simulationError && (
              <p role="alert" className="form-error mt-3">
                {simulationError}
              </p>
            )}
            {simulation && (
              <div className="mt-5 rounded-lg border p-4">
                <div className="flex flex-wrap gap-7">
                  <Metric label="Before" value={simulation.before.final.toFixed(1)} />
                  <Metric label="Projected after" value={simulation.after.final.toFixed(1)} />
                  <Metric
                    label="Score uplift"
                    value={
                      (simulation.scoreUplift > 0 ? "+" : "") + simulation.scoreUplift.toFixed(1)
                    }
                  />
                  <Metric
                    label="Gate cap"
                    value={simulation.before.gateCap + " → " + simulation.after.gateCap}
                  />
                </div>
                <p className="text-sm mt-4">
                  {simulation.capChanged
                    ? "Projected inputs change the active scoring cap."
                    : "Projected inputs do not change the active scoring cap."}{" "}
                  {simulation.inputsChanged} control(s) simulated.
                </p>
                <div className="grid gap-5 lg:grid-cols-2 mt-5">
                  <ScoreComparison
                    title="Projected services"
                    before={simulation.before.services}
                    after={simulation.after.services}
                  />
                  <ScoreComparison
                    title="Projected dimensions"
                    before={simulation.before.dimensions}
                    after={simulation.after.dimensions}
                  />
                </div>
                <p className="text-xs text-muted-foreground mt-4">
                  Simulation only. No assessment, response, evidence record, score run or release
                  state is written.
                </p>
              </div>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}
function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-28">
      <small className="block text-muted-foreground">{label}</small>
      <strong className="text-2xl tabular-nums">{value}</strong>
    </div>
  );
}
function ScoreComparison({
  title,
  before,
  after,
}: {
  title: string;
  before: Array<any>;
  after: Array<any>;
}) {
  return (
    <div>
      <h3 className="font-semibold mb-2">{title}</h3>
      <div className="table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>Area</th>
              <th>Before</th>
              <th>After</th>
              <th>Movement</th>
            </tr>
          </thead>
          <tbody>
            {after.map((row) => {
              const old = before.find((item) =>
                item.code ? item.code === row.code : item.name === row.name,
              );
              const delta = old ? Number((row.combined - old.combined).toFixed(1)) : null;
              return (
                <tr key={row.code ?? row.name}>
                  <td>{row.name}</td>
                  <td>{old ? Number(old.combined).toFixed(1) : "—"}</td>
                  <td>{Number(row.combined).toFixed(1)}</td>
                  <td>{delta === null ? "—" : (delta > 0 ? "+" : "") + delta.toFixed(1)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
