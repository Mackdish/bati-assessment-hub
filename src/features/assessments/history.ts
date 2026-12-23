// Organisation score history: results issued on the platform plus prior results entered
// from earlier assessments (the workbook's "BATI History").

export type PriorResult = {
  id: string;
  organization_id: string;
  assessment_reference: string;
  assessment_date: string;
  period: string;
  methodology_version: string;
  sector: string;
  bati_score: number | string;
  trust_level: string;
  confidence: string;
  trust_gap: number | string | null;
  release_status: string;
  notes: string;
};

export type HistoryPoint = {
  date: string;
  reference: string;
  score: number;
  source: "Issued" | "Entered";
};

/** One timeline sorted by date; an entered result with the same reference as an issued one is dropped. */
export function mergeHistory(
  issued: { reference: string; date: string; score: number }[],
  prior: Pick<PriorResult, "assessment_reference" | "assessment_date" | "bati_score">[],
): HistoryPoint[] {
  const issuedRefs = new Set(issued.map((i) => i.reference.toUpperCase()));
  return [
    ...issued.map((i) => ({ ...i, source: "Issued" as const })),
    ...prior
      .filter((p) => !issuedRefs.has(p.assessment_reference.toUpperCase()))
      .map((p) => ({
        date: p.assessment_date,
        reference: p.assessment_reference,
        score: Number(p.bati_score),
        source: "Entered" as const,
      })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.reference.localeCompare(b.reference));
}
