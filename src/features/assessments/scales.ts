// The BATI workbook's scoring scales ("BATI Configuration").

export const CONTROL_SCALE = [
  { score: 0, label: "Absent / failed" },
  { score: 1, label: "Ad hoc / materially deficient" },
  { score: 2, label: "Developing / partially implemented" },
  { score: 3, label: "Implemented / operating effectively" },
  { score: 4, label: "Optimised / continuously improved" },
] as const;

export const EVIDENCE_SCALE = [
  { score: 0, label: "No usable evidence" },
  { score: 1, label: "Assertion / incomplete" },
  { score: 2, label: "Documented" },
  { score: 3, label: "Operationally evidenced" },
  { score: 4, label: "Independently assured" },
] as const;

export const controlScoreLabel = (score: number | null | undefined) =>
  score === null || score === undefined ? "" : (CONTROL_SCALE[score]?.label ?? "");
