import { useMemo } from "react";
import type { WorkspaceData } from "@/features/assessments/queries";
import { MATURITY_BANDS, heatColour, serviceHeatmap } from "@/features/assessments/heatmap";
import { Panel } from "./primitives";

const pct = (n: number | null) => (n === null ? "–" : `${n.toFixed(1)}%`);

/** The workbook's Service Maturity Heatmap for one assessment, from its live control scores. */
export function ServiceReadinessHeatmap({
  data,
  assessment,
}: {
  data: WorkspaceData;
  assessment: { id: string; organization_id: string; methodology_version_id: string | null };
}) {
  const rows = useMemo(
    () =>
      serviceHeatmap({
        services: (data.services as any[]).filter(
          (s) => s.methodology_version_id === assessment.methodology_version_id,
        ),
        controls: (data.controls as any[]).filter(
          (c) => c.methodology_version_id === assessment.methodology_version_id,
        ),
        evaluations: (data.evaluations as any[]).filter((e) => e.assessment_id === assessment.id),
        evidence: ((data as any).evidenceRecords ?? []).filter(
          (r: any) => r.assessment_id === assessment.id,
        ),
        remediations: ((data as any).remediations ?? []).filter(
          (r: any) => r.organization_id === assessment.organization_id,
        ),
      }),
    [data, assessment.id, assessment.organization_id, assessment.methodology_version_id],
  );
  if (!rows.length) return null;
  return (
    <Panel
      title="Service readiness heatmap"
      subtitle="Readiness per BATI service: the sum of applicable control scores divided by 4 × applicable controls, coloured from red (0%) through amber (60%) to green (100%)."
    >
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              {[
                "Service",
                "Readiness",
                "Maturity band",
                "Applicable",
                "Assessed",
                "Critical findings",
                "Open remediation",
                "Evidence coverage",
              ].map((h) => (
                <th key={h} className="p-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.service_id} className="border-b">
                <td className="p-2">{r.service}</td>
                <td
                  className="p-2 font-medium tabular-nums"
                  style={{ background: heatColour(r.readiness) }}
                >
                  {pct(r.readiness)}
                </td>
                <td className="p-2">{r.band}</td>
                <td className="p-2 tabular-nums">{r.applicable}</td>
                <td className="p-2 tabular-nums">{r.assessed}</td>
                <td className="p-2 tabular-nums">{r.critical_findings}</td>
                <td className="p-2 tabular-nums">{r.open_remediation}</td>
                <td
                  className="p-2 tabular-nums"
                  style={{ background: heatColour(r.evidence_coverage) }}
                >
                  {pct(r.evidence_coverage)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="panel-body pt-2 text-xs text-muted-foreground">
        Maturity bands: {MATURITY_BANDS.map((b) => `${b.band} ${b.label}`).join(" · ")}. Readiness
        is a management view and differs from the weighted BATI score; it is not a regulatory
        rating.
      </p>
    </Panel>
  );
}
