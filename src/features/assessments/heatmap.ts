// Service readiness heatmap from the BATI workbook's Dashboard ("Service Maturity Heatmap").
// Pure: readiness % = sum of applicable control scores / (4 x applicable controls).

export const MATURITY_BANDS = [
  { band: "Initial", from: 0, label: "0–39%" },
  { band: "Developing", from: 40, label: "40–59%" },
  { band: "Controlled", from: 60, label: "60–74%" },
  { band: "Managed", from: 75, label: "75–89%" },
  { band: "Advanced", from: 90, label: "90–100%" },
] as const;

export function maturityBand(percent: number | null): string {
  if (percent === null) return "Not assessed";
  return [...MATURITY_BANDS].reverse().find((b) => percent >= b.from)!.band;
}

const CLOSED = new Set(["closed", "completed", "resolved", "accepted risk"]);

export type HeatmapRow = {
  service_id: string;
  service: string;
  readiness: number | null;
  applicable: number;
  assessed: number;
  critical_findings: number;
  open_remediation: number;
  evidence_coverage: number | null;
  band: string;
};

export function serviceHeatmap(input: {
  services: { id: string; code?: string; name?: string; position?: number }[];
  controls: { id: string; service_id: string; applicable_status?: string | null }[];
  evaluations: {
    control_id: string;
    applicability?: string | null;
    score?: number | null;
    finding_severity?: string | null;
    evidence_id?: string | null;
  }[];
  /** Evidence records of the assessment with their control. */
  evidence: { control_id?: string | null }[];
  /** The organisation's remediation actions with their control. */
  remediations: { control_id?: string | null; status?: string | null }[];
}): HeatmapRow[] {
  const evaluation = new Map(input.evaluations.map((e) => [e.control_id, e]));
  const evidenced = new Set(input.evidence.map((e) => e.control_id).filter(Boolean) as string[]);
  const serviceOf = new Map(input.controls.map((c) => [c.id, c.service_id]));
  const round = (n: number) => Math.round(n * 10) / 10;
  return [...input.services]
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .map((service) => {
      const controls = input.controls.filter((c) => c.service_id === service.id);
      const applicable = controls.filter(
        (c) => (evaluation.get(c.id)?.applicability ?? c.applicable_status) === "Yes",
      );
      const scored = applicable.filter((c) => typeof evaluation.get(c.id)?.score === "number");
      const total = scored.reduce((sum, c) => sum + (evaluation.get(c.id)!.score as number), 0);
      const readiness = scored.length ? round((100 * total) / (4 * applicable.length)) : null;
      const withEvidence = applicable.filter(
        (c) => evaluation.get(c.id)?.evidence_id || evidenced.has(c.id),
      ).length;
      return {
        service_id: service.id,
        service: service.name ?? service.code ?? "",
        readiness,
        applicable: applicable.length,
        assessed: scored.length,
        critical_findings: controls.filter(
          (c) => evaluation.get(c.id)?.finding_severity === "Critical",
        ).length,
        open_remediation: input.remediations.filter(
          (r) =>
            r.control_id &&
            serviceOf.get(r.control_id) === service.id &&
            !CLOSED.has((r.status ?? "").toLowerCase()),
        ).length,
        evidence_coverage: applicable.length
          ? round((100 * withEvidence) / applicable.length)
          : null,
        band: maturityBand(readiness),
      };
    });
}

/** Red (0%) through amber (60%) to green (100%), as the workbook's colour scale. */
export function heatColour(percent: number | null): string {
  if (percent === null) return "transparent";
  const p = Math.max(0, Math.min(100, percent));
  const hue = p <= 60 ? (p / 60) * 45 : 45 + ((p - 60) / 40) * 75;
  return `hsl(${Math.round(hue)} 75% 50% / 0.28)`;
}
